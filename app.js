import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, deleteDoc, query, orderBy, limit, where,
  runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const $ = s => document.querySelector(s), ov = $('#ov');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ini = n => String(n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
const stars = n => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));
const safeImg = s => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s || '') ? s : '';
const safeLink = s => /^https?:\/\//i.test(s || '') ? s : '';
const avg = p => p.ratingCount ? p.ratingSum / p.ratingCount : 0;
const ms = p => p.createdAt?.toMillis?.() || 0;
const MSGS = {
  'auth/invalid-credential': 'Wrong email or password', 'auth/wrong-password': 'Wrong email or password', 'auth/user-not-found': 'No account with that email. Try Sign up.',
  'auth/email-already-in-use': 'That email already has an account. Try Log in.', 'auth/weak-password': 'Password needs 6 or more characters',
  'auth/invalid-email': 'Enter a valid email address', 'auth/popup-closed-by-user': 'The Google window was closed', 'auth/cancelled-popup-request': 'The Google window was closed',
  'auth/popup-blocked': 'Your browser blocked the Google popup. Allow popups and try again.',
  'auth/unauthorized-domain': 'Add this website in Firebase → Authentication → Settings → Authorized domains',
  'auth/operation-not-allowed': 'This sign-in method is not turned on in Firebase yet', 'auth/too-many-requests': 'Too many tries. Wait a minute and retry.',
  'auth/network-request-failed': 'No internet connection', 'permission-denied': 'Not allowed. Check that firestore.rules was published in Firebase.',
  'unavailable': 'Cannot reach the database. Check your internet.' };
const msg = e => MSGS[e?.code] || MSGS[String(e?.code || '').replace('firestore/', '')] || e?.message || 'Something went wrong';

let auth, db, user = null, following = new Set(), tab = 'all', posts = [], pick = 0, openId = null, timer, busy = false, routed = false;

function toast(t) { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(timer); timer = setTimeout(() => e.style.display = 'none', 2600); }
const name = () => user.displayName || (user.email || 'user').split('@')[0];
const need = () => { if (user) return true; login('Log in to do that.'); return false; };
const setErr = m => { const x = $('#er'); if (x) x.textContent = m; };

function configured() { return firebaseConfig.apiKey && !String(firebaseConfig.apiKey).startsWith('PASTE'); }

// ---------- feed ----------
async function loadPosts() {
  try {
    if (tab === 'fol') {
      const ids = [...following].slice(0, 30);
      posts = ids.length ? (await getDocs(query(collection(db, 'posts'), where('uid', 'in', ids), limit(100)))).docs.map(d => ({ id: d.id, ...d.data() })) : [];
    } else {
      posts = (await getDocs(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(100)))).docs.map(d => ({ id: d.id, ...d.data() }));
    }
    posts.sort((a, b) => ms(b) - ms(a));
  } catch (e) { posts = []; $('#feed').innerHTML = `<div class="empty">${esc(msg(e))}</div>`; return; }
  render();
}
const fbtn = p => user && user.uid === p.uid ? '' : `<button class="btn ${following.has(p.uid) ? 'on' : ''}" data-follow="${esc(p.uid)}">${following.has(p.uid) ? 'Following' : 'Follow'}</button>`;
const pic = (p, style = '') => safeImg(p.image) ? `<img class="pimg" ${style} loading="lazy" alt="${esc(p.title)}" src="${safeImg(p.image)}">` : `<div class="noimg" ${style}>🛍️</div>`;
function render() {
  const q = $('#q').value.trim().toLowerCase();
  const list = posts.filter(p => !q || `${p.title} ${p.description} ${p.author}`.toLowerCase().includes(q));
  $('#feed').innerHTML = list.map(p => `<article class="post" data-open="${esc(p.id)}">
   <div class="ph"><div class="av">${esc(ini(p.author))}</div><div class="who"><b>${esc(p.author)}</b><br><small>posted a product</small></div>${fbtn(p)}</div>
   ${pic(p)}
   <div class="pb"><h3>${esc(p.title)}</h3><span class="stars">${stars(avg(p))}</span> <small>${p.ratingCount ? avg(p).toFixed(1) + ' (' + p.ratingCount + ')' : 'No ratings yet'}</small>
   <p>${esc((p.description || '').slice(0, 120))}${(p.description || '').length > 120 ? '…' : ''}</p>
   <div class="row"><button data-open="${esc(p.id)}">Rate and review</button><button data-share="${esc(p.id)}">Share</button></div></div></article>`).join('')
    || `<div class="empty">${tab === 'fol' ? 'Follow people to see their products here.' : q ? 'No products match your search.' : 'No products yet. Be the first to post one!'}</div>`;
}

// ---------- modals ----------
function close() { ov.classList.remove('show'); ov.innerHTML = ''; openId = null; if (location.hash) history.replaceState(null, '', location.pathname + location.search); }
const modal = h => { ov.innerHTML = `<div class="modal"><button class="x" data-close aria-label="Close">×</button>${h}</div>`; ov.classList.add('show'); };
function login(m) {
  modal(`<h2>Join Revu</h2>${m ? `<p>${esc(m)}</p>` : ''}
  <button class="g" type="button" data-google><svg width="18" height="18" viewBox="0 0 48 48"><path fill="#4285F4" d="M45 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.7-2 5-4.3 6.5v5.4h7c4.1-3.8 6.5-9.4 6.5-15.9z"/><path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-7-5.4c-2 1.3-4.5 2.1-7.5 2.1-5.8 0-10.7-3.9-12.4-9.2H4.4v5.6C8 41.6 15.4 46 24 46z"/><path fill="#FBBC05" d="M11.6 28.2c-.4-1.3-.7-2.7-.7-4.2s.3-2.9.7-4.2v-5.6H4.4C2.9 17.1 2 20.4 2 24s.9 6.9 2.4 9.8l7.2-5.6z"/><path fill="#EA4335" d="M24 10.6c3.2 0 6.1 1.1 8.4 3.3l6.2-6.2C34.9 4.1 29.9 2 24 2 15.4 2 8 6.9 4.4 14.1l7.2 5.6c1.7-5.2 6.6-9.1 12.4-9.1z"/></svg>Continue with Google</button>
  <div class="or">or use your own account</div>
  <form id="af" novalidate><label for="an">Name (for new accounts)</label><input id="an" autocomplete="name" maxlength="60">
  <label for="ae">Email</label><input id="ae" type="email" required autocomplete="email">
  <label for="ap">Password (6+ characters)</label><input id="ap" type="password" minlength="6" required autocomplete="current-password">
  <div class="err" id="er"></div><div class="two"><button class="btn" type="submit">Log in</button><button class="btn p" type="button" data-signup>Sign up</button></div></form>`);
}
async function guard(fn) { if (busy) return; busy = true; try { await fn(); } catch (e) { setErr(msg(e)); toast(msg(e)); } finally { busy = false; } }
function emailAuth(mode) {
  return guard(async () => {
    const em = $('#ae').value.trim(), pw = $('#ap').value;
    if (!em || !pw) return setErr('Enter your email and password');
    if (mode === 'signup') {
      const c = await createUserWithEmailAndPassword(auth, em, pw);
      await updateProfile(c.user, { displayName: $('#an').value.trim().slice(0, 60) || em.split('@')[0] });
    } else await signInWithEmailAndPassword(auth, em, pw);
    close(); toast('Welcome to Revu');
  });
}
const googleAuth = () => guard(async () => { await signInWithPopup(auth, new GoogleAuthProvider()); close(); toast('Welcome to Revu'); });

async function detail(id) {
  try {
    const ps = await getDoc(doc(db, 'posts', id));
    if (!ps.exists()) { toast('That product was not found'); close(); return; }
    const p = { id: ps.id, ...ps.data() };
    const reviews = (await getDocs(query(collection(db, 'posts', id, 'reviews'), orderBy('createdAt', 'desc'), limit(50)))).docs.map(d => d.data());
    const mine = user && reviews.find(r => r.uid === user.uid);
    openId = id; pick = mine ? mine.rating : 0; history.replaceState(null, '', '#p' + id);
    const own = user && user.uid === p.uid;
    modal(`<div class="ph" style="padding:0 30px 8px 0"><div class="av">${esc(ini(p.author))}</div><div class="who"><b>${esc(p.author)}</b></div>${fbtn(p)}</div>
    ${pic(p, 'style="border-radius:10px"')}
    <h2 style="margin-top:12px">${esc(p.title)}</h2><span class="stars">${stars(avg(p))}</span> <small>${p.ratingCount ? avg(p).toFixed(1) + ' from ' + p.ratingCount + ' review' + (p.ratingCount > 1 ? 's' : '') : 'No reviews yet'}</small>
    <p style="overflow-wrap:anywhere">${esc(p.description)}</p>${safeLink(p.link) ? `<p><a href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">View the product</a></p>` : ''}
    <div class="row"><button data-share="${esc(id)}">Share</button>${own ? `<button data-del="${esc(id)}">Delete</button>` : ''}</div>
    <h3>${mine ? 'Your review' : 'Write a review'}</h3>
    ${own ? '<p class="empty" style="padding:6px 0">This is your product. Other people will review it.</p>' : `<form id="rf"><div class="pick">${[1, 2, 3, 4, 5].map(i => `<button type="button" data-star="${i}" class="${i <= pick ? 'f' : ''}" aria-label="${i} stars">★</button>`).join('')}</div>
    <textarea id="rt" placeholder="Share what you liked or didn’t" required maxlength="400">${esc(mine ? mine.text : '')}</textarea><div class="err" id="er"></div><button class="btn p" type="submit">${mine ? 'Update review' : 'Post review'}</button></form>`}
    <h3>Reviews</h3>${reviews.length ? reviews.map(r => `<div class="rv"><b>${esc(r.author)}</b> <span class="stars">${stars(r.rating)}</span><div>${esc(r.text)}</div></div>`).join('') : '<div class="empty">Be the first to review this.</div>'}`);
  } catch (e) { toast(msg(e)); }
}

const shrink = file => new Promise((res, rej) => {
  const r = new FileReader();
  r.onerror = () => rej(new Error('Could not read that photo'));
  r.onload = () => { const i = new Image();
    i.onerror = () => rej(new Error('Use a JPG, PNG or WEBP photo'));
    i.onload = () => { const s = Math.min(1, 640 / Math.max(i.width, i.height)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(i.width * s)); c.height = Math.max(1, Math.round(i.height * s));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', .72)); };
    i.src = r.result; };
  r.readAsDataURL(file);
});

function postForm() {
  if (!need()) return;
  modal(`<h2>Post a product</h2><form id="pf"><label for="pt">Product name</label><input id="pt" required maxlength="80">
  <label for="pl">Product link (optional)</label><input id="pl" type="url" placeholder="https://">
  <label for="pi">Photo (optional)</label><input id="pi" type="file" accept="image/*">
  <label for="pd">What should people know?</label><textarea id="pd" required maxlength="500"></textarea>
  <div class="err" id="er"></div><button class="btn p" type="submit" style="width:100%">Post</button></form>`);
}

async function toggleFollow(uid) {
  if (!need() || busy) return; busy = true;
  try {
    const r = doc(db, 'users', user.uid, 'following', uid);
    if (following.has(uid)) { await deleteDoc(r); following.delete(uid); } else { await setDoc(r, { at: serverTimestamp() }); following.add(uid); }
    document.querySelectorAll(`[data-follow="${CSS.escape(uid)}"]`).forEach(b => { const f = following.has(uid); b.textContent = f ? 'Following' : 'Follow'; b.classList.toggle('on', f); });
    if (tab === 'fol') await loadPosts();
  } catch (e) { toast(msg(e)); } finally { busy = false; }
}

// ---------- events ----------
function wire() {
  document.addEventListener('click', async e => {
    if (e.target === ov) return close();
    const t = e.target.closest('[data-tab],[data-open],[data-follow],[data-share],[data-close],[data-star],[data-google],[data-signup],[data-del]');
    if (!t) return; const d = t.dataset;
    if (d.tab) { tab = d.tab; document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b === t)); if (tab === 'fol' && !user) login('Log in to see people you follow.'); loadPosts(); }
    else if ('close' in d) close();
    else if ('google' in d) googleAuth();
    else if ('signup' in d) emailAuth('signup');
    else if (d.star) { pick = +d.star; document.querySelectorAll('.pick button').forEach(b => b.classList.toggle('f', +b.dataset.star <= pick)); }
    else if (d.share) { e.stopPropagation(); const u = location.origin + location.pathname + '#p' + d.share; try { await navigator.clipboard.writeText(u); toast('Link copied'); } catch (x) { toast(u); } }
    else if (d.follow) { e.stopPropagation(); toggleFollow(d.follow); }
    else if (d.del) { if (!confirm('Delete this product?')) return; try { await deleteDoc(doc(db, 'posts', d.del)); close(); toast('Deleted'); loadPosts(); } catch (x) { toast(msg(x)); } }
    else if (d.open) detail(d.open);
  });
  document.addEventListener('submit', e => {
    e.preventDefault(); const f = e.target;
    if (f.id === 'af') emailAuth('login');
    else if (f.id === 'pf') guard(async () => {
      if (!need()) return;
      const link = $('#pl').value.trim(); if (link && !safeLink(link)) return setErr('Link must start with http:// or https://');
      const file = $('#pi').files[0]; const image = file ? await shrink(file) : '';
      await addDoc(collection(db, 'posts'), { uid: user.uid, author: name(), title: $('#pt').value.trim(), link, description: $('#pd').value.trim(), image, ratingSum: 0, ratingCount: 0, createdAt: serverTimestamp() });
      close(); tab = 'all'; document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === 'all')); await loadPosts(); toast('Posted');
    });
    else if (f.id === 'rf') guard(async () => {
      if (!need()) return; if (!pick) return setErr('Tap the stars to rate first.');
      const id = openId, text = $('#rt').value.trim(); if (!text) return setErr('Write a short review');
      await runTransaction(db, async tx => {
        const pr = doc(db, 'posts', id), rr = doc(db, 'posts', id, 'reviews', user.uid);
        const [ps, rs] = await Promise.all([tx.get(pr), tx.get(rr)]);
        if (!ps.exists()) throw new Error('This product was removed');
        let sum = ps.data().ratingSum, cnt = ps.data().ratingCount;
        if (rs.exists()) sum -= rs.data().rating; else cnt += 1;
        tx.set(rr, { uid: user.uid, author: name(), rating: pick, text, createdAt: serverTimestamp() });
        tx.update(pr, { ratingSum: sum + pick, ratingCount: cnt });
      });
      toast('Review saved'); await detail(id); loadPosts();
    });
  });
  $('#auth').onclick = async () => { if (user) { await signOut(auth); toast('Logged out'); } else login(); };
  $('#post').onclick = postForm;
  $('#q').oninput = () => { clearTimeout($('#q').t); $('#q').t = setTimeout(render, 200); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  window.addEventListener('hashchange', () => { const m = location.hash.match(/^#p(\w+)$/); if (m && m[1] !== openId) detail(m[1]); });
}

// ---------- start ----------
if (!configured()) {
  $('#feed').innerHTML = '<div class="empty"><b>Almost there.</b><br>Open <code>firebase-config.js</code> and paste your Firebase keys (see SETUP.md).</div>';
} else {
  try {
    const app = initializeApp(firebaseConfig); auth = getAuth(app); db = getFirestore(app); wire();
    onAuthStateChanged(auth, async u => {
      user = u; following = new Set(); $('#auth').textContent = u ? 'Log out' : 'Log in';
      if (u) { try { (await getDocs(collection(db, 'users', u.uid, 'following'))).forEach(d => following.add(d.id)); } catch (e) {} }
      await loadPosts();
      if (!routed) { routed = true; const m = location.hash.match(/^#p(\w+)$/); if (m) detail(m[1]); }
    });
  } catch (e) { $('#feed').innerHTML = `<div class="empty">Could not start: ${esc(msg(e))}</div>`; }
}
