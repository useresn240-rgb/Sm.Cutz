// ==========================================
// 1. HIER DEINE DATEN EINTRAGEN
// ==========================================
const SUPABASE_URL = 'https://nbspgrjgxcrelhuqyytf.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_xWsMql6hP-6qaER78SEU2w_9HcFVR1C';
const ADMIN_PASSWORD = 'meinGeheimesAdminPasswort123'; // <-- Ändere dieses Passwort!
const SECRET_SCAN_TOKEN = 'smcutz_nfc_2026'; // Geheimwort für deinen NFC-Tag

// Supabase initialisieren
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentCustomer = null;
let allCustomers = [];
let pendingScan = false;

// ==========================================
// 2. START & EVENT-LISTENER
// ==========================================
window.addEventListener('DOMContentLoaded', async () => {
  // Buttons & Formulare verknüpfen
  document.getElementById('tabRegister')?.addEventListener('click', () => switchAuthTab('register'));
  document.getElementById('tabLogin')?.addEventListener('click', () => switchAuthTab('login'));
  document.getElementById('registerForm')?.addEventListener('submit', handleRegister);
  document.getElementById('loginForm')?.addEventListener('submit', handleLogin);
  document.getElementById('logoutCustomerBtn')?.addEventListener('click', logoutCustomer);
  document.getElementById('copyCustomerCodeBtn')?.addEventListener('click', copyCustomerCode);
  document.getElementById('copyTrimlyBtn')?.addEventListener('click', copyTrimlyCode);

  // Admin Buttons & Formulare
  document.getElementById('adminToggleBtn')?.addEventListener('click', openAdminSection);
  document.getElementById('closeAdminLoginBtn')?.addEventListener('click', () => {
    document.getElementById('adminLoginSection').classList.add('hidden');
  });
  document.getElementById('adminLoginForm')?.addEventListener('submit', handleAdminLogin);
  document.getElementById('adminLogoutBtn')?.addEventListener('click', () => {
    sessionStorage.removeItem('smcutz_admin');
    document.getElementById('adminDashboardSection').classList.add('hidden');
  });
  document.getElementById('adminSearchInput')?.addEventListener('input', renderAdminCustomers);

  // NFC-Scan prüfen
  const urlParams = new URLSearchParams(window.location.search);
  const scanParam = urlParams.get('scan');

  if (scanParam === SECRET_SCAN_TOKEN) {
    pendingScan = true;
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  // Gespeicherten Kunden laden
  const savedCode = localStorage.getItem('smcutz_customer_code');
  if (savedCode) {
    await loadCustomerByCode(savedCode);
  } else if (pendingScan) {
    showToast('NFC-Tag erkannt! Registriere dich kurz oder gib deinen Code ein.', 'warning');
  }
});

// ==========================================
// 3. KUNDEN-LOGIN & REGISTRIERUNG
// ==========================================
function switchAuthTab(tab) {
  const tabRegister = document.getElementById('tabRegister');
  const tabLogin = document.getElementById('tabLogin');
  const registerForm = document.getElementById('registerForm');
  const loginForm = document.getElementById('loginForm');

  if (tab === 'login') {
    tabLogin?.classList.add('active');
    tabRegister?.classList.remove('active');
    loginForm?.classList.remove('hidden');
    registerForm?.classList.add('hidden');
  } else {
    tabRegister?.classList.add('active');
    tabLogin?.classList.remove('active');
    registerForm?.classList.remove('hidden');
    loginForm?.classList.add('hidden');
}
  }

async function handleRegister(e) {
  e.preventDefault();
  const nameInput = document.getElementById('regName').value.trim();
  if (!nameInput) return;

  const btn = e.target.querySelector('button');
  btn.disabled = true;
  btn.textContent = 'Wird erstellt...';

  const randomNum = Math.floor(1000 + Math.random() * 9000);
  const newCode = `SM-${randomNum}`;

  const { data, error } = await supabaseClient
    .from('customers')
    .insert([{ name: nameInput, code: newCode, stamps: 0, free_cuts: 0 }])
    .select()
    .single();

  btn.disabled = false;
  btn.textContent = 'Karte erstellen & Code holen 🚀';

  if (error) {
    console.error('Supabase Insert Fehler:', error);
    showToast('Fehler bei der Registrierung (Datenbank-Berechtigung prüfen).', 'error');
    return;
  }

  localStorage.setItem('smcutz_customer_code', data.code);
  currentCustomer = data;
  showToast(`Willkommen ${data.name}! Dein Code: ${data.code}`, 'success');
  await checkAndApplyPendingScan();
  renderCustomerCard();
}

async function handleLogin(e) {
  e.preventDefault();
  const codeInput = document.getElementById('loginCode').value.trim().toUpperCase();
  if (!codeInput) return;

  await loadCustomerByCode(codeInput, true);
}

async function loadCustomerByCode(code, isManualLogin = false) {
  const { data, error } = await supabaseClient
    .from('customers')
    .select('*')
    .eq('code', code)
    .single();

  if (error || !data) {
    if (isManualLogin) {
      showToast('Code nicht gefunden. Bitte überprüfe deine Eingabe.', 'error');
    } else {
      localStorage.removeItem('smcutz_customer_code');
    }
    return;
  }

  localStorage.setItem('smcutz_customer_code', data.code);
  currentCustomer = data;
  await checkAndApplyPendingScan();
  renderCustomerCard();
}

// ==========================================
// 4. STEMPEL-LOGIK & ANTI-SCHUMMEL-SCHUTZ
// ==========================================
async function checkAndApplyPendingScan() {
  if (!pendingScan || !currentCustomer) return;
  pendingScan = false;

  if (currentCustomer.last_scan) {
    const lastScanTime = new Date(currentCustomer.last_scan).getTime();
    const hoursPassed = (Date.now() - lastScanTime) / (1000 * 60 * 60);

    if (hoursPassed < 12) {
      showToast('Du hast heute bereits einen Stempel gesammelt!', 'warning');
      return;
    }
  }

  let newStamps = currentCustomer.stamps + 1;
  let newFreeCuts = currentCustomer.free_cuts;
  let message = '+1 Stempel erfolgreich gesammelt!';

  if (newStamps >= 8) {
    newStamps = 0;
    newFreeCuts += 1;
    message = '🎉 8 Schnitte voll! Du hast 1 Free Cut erhalten!';
  }

  const { data, error } = await supabaseClient
    .from('customers')
    .update({
      stamps: newStamps,
      free_cuts: newFreeCuts,
      last_scan: new Date().toISOString()
    })
    .eq('id', currentCustomer.id)
    .select()
    .single();

  if (!error && data) {
    currentCustomer = data;
    showToast(message, 'success');
  }
}

function renderCustomerCard() {
  if (!currentCustomer) return;

  document.getElementById('authBox').classList.add('hidden');
  document.getElementById('customerCardBox').classList.remove('hidden');

  document.getElementById('customerNameDisplay').textContent = `Hey, ${currentCustomer.name}`;
  document.getElementById('customerCodeDisplay').textContent = currentCustomer.code;
  document.getElementById('stampProgressText').textContent = `${currentCustomer.stamps} / 8 Cuts`;

  const freeBanner = document.getElementById('freeCutBanner');
  if (currentCustomer.free_cuts > 0) {
    freeBanner.classList.remove('hidden');
    document.getElementById('freeCutCount').textContent = currentCustomer.free_cuts;
  } else {
    freeBanner.classList.add('hidden');
  }

  const grid = document.getElementById('stampsGrid');
  grid.innerHTML = '';

  for (let i = 1; i <= 9; i++) {
    const div = document.createElement('div');
    div.className = 'stamp-slot';

    if (i <= 8) {
      if (i <= currentCustomer.stamps) {
        div.classList.add('filled');
        div.innerHTML = '✂️<span>Cut #' + i + '</span>';
      } else {
        div.innerHTML = '<span>#' + i + '</span>';
      }
    } else {
      div.classList.add('free-slot');
      if (currentCustomer.free_cuts > 0) {
        div.classList.add('unlocked');
        div.innerHTML = '🎁<span>GRATIS!</span>';
      } else {
        div.innerHTML = '👑<span>FREE CUT</span>';
      }
    }
    grid.appendChild(div);
  }
}

function logoutCustomer() {
  localStorage.removeItem('smcutz_customer_code');
  currentCustomer = null;
  document.getElementById('customerCardBox').classList.add('hidden');
  document.getElementById('authBox').classList.remove('hidden');
}

// ==========================================
// 5. HILFSFUNKTIONEN (KOPIEREN & TOAST)
// ==========================================
function copyTrimlyCode() {
  navigator.clipboard.writeText('V7I-AT0');
  showToast('Trimly-Code V7I-AT0 kopiert!', 'success');
}

function copyCustomerCode() {
  if (!currentCustomer) return;
  navigator.clipboard.writeText(currentCustomer.code);
  showToast(`Dein Code ${currentCustomer.code} wurde kopiert!`, 'success');
}

function showToast(msg, type = '') {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.className = `toast ${type}`;
  toast.classList.remove('hidden');
  setTimeout(() => {
    toast.classList.add('hidden');
  }, 4500);
}

// ==========================================
// 6. ADMIN-PANEL
// ==========================================
function openAdminSection() {
  if (sessionStorage.getItem('smcutz_admin') === 'true') {
    openAdminDashboard();
  } else {
    const loginSec = document.getElementById('adminLoginSection');
    loginSec.classList.remove('hidden');
    loginSec.scrollIntoView({ behavior: 'smooth' });
  }
}

function handleAdminLogin(e) {
  e.preventDefault();
  const pw = document.getElementById('adminPasswordInput').value;
  if (pw === ADMIN_PASSWORD) {
    sessionStorage.setItem('smcutz_admin', 'true');
    document.getElementById('adminLoginSection').classList.add('hidden');
    openAdminDashboard();
  } else {
    showToast('Falsches Admin-Passwort!', 'error');
  }
}

async function openAdminDashboard() {
  const dash = document.getElementById('adminDashboardSection');
  dash.classList.remove('hidden');
  dash.scrollIntoView({ behavior: 'smooth' });
  await fetchAllCustomers();
}

async function fetchAllCustomers() {
  const { data, error } = await supabaseClient
    .from('customers')
    .select('*')
    .order('created_at', { ascending: false });

  if (!error && data) {
    allCustomers = data;
    renderAdminCustomers();
  }
}

function renderAdminCustomers() {
  const list = document.getElementById('adminCustomersList');
  const query = (document.getElementById('adminSearchInput')?.value || '').toLowerCase();

  // Statistiken aktualisieren
  document.getElementById('totalCustomersStat').textContent = allCustomers.length;
  const totalCuts = allCustomers.reduce((sum, c) => sum + (c.stamps || 0) + (c.free_cuts || 0) * 8, 0);
  document.getElementById('totalCutsStat').textContent = totalCuts;

  const filtered = allCustomers.filter(c =>
    c.name.toLowerCase().includes(query) || c.code.toLowerCase().includes(query)
  );

  if (filtered.length === 0) {
    list.innerHTML = '<p class="form-hint">Keine Kunden gefunden.</p>';
    return;
  }

  list.innerHTML = filtered.map(c => `
    <div class="admin-customer-item">
      <div class="admin-customer-header">
        <div>
          <strong>${c.name}</strong>
          <div style="font-size: 0.78rem; color: #64748b;">Code: <strong>${c.code}</strong> • Stempel: ${c.stamps}/8 • Free Cuts: ${c.free_cuts}</div>
        </div>
      </div>
      <div class="admin-customer-actions">
        <button class="btn-mini add" onclick="adminUpdateCustomer('${c.id}', 1, 0)">+1 Stempel</button>
        <button class="btn-mini" onclick="adminUpdateCustomer('${c.id}', -1, 0)">-1 Stempel</button>
        <button class="btn-mini redeem" onclick="adminUpdateCustomer('${c.id}', 0, -1)">Free Cut einlösen</button>
        <button class="btn-mini" onclick="adminUpdateCustomer('${c.id}', 0, 1)">+1 Free Cut</button>
        <button class="btn-mini delete" onclick="adminDeleteCustomer('${c.id}', '${c.name}')">Löschen</button>
      </div>
    </div>
  `).join('');
}

async function adminUpdateCustomer(id, stampDelta, freeCutDelta) {
  const customer = allCustomers.find(c => c.id === id);
  if (!customer) return;

  let newStamps = customer.stamps + stampDelta;
  let newFreeCuts = customer.free_cuts + freeCutDelta;

  if (newStamps < 0) newStamps = 0;
  if (newFreeCuts < 0) {
    showToast('Kunde hat keine Free Cuts zum Einlösen!', 'warning');
    return;
  }

  if (newStamps >= 8) {
    newStamps = 0;
    newFreeCuts += 1;
  }

  const { error } = await supabaseClient
    .from('customers')
    .update({ stamps: newStamps, free_cuts: newFreeCuts })
    .eq('id', id);

  if (!error) {
    showToast('Kundendaten aktualisiert!', 'success');
    await fetchAllCustomers();
    if (currentCustomer && currentCustomer.id === id) {
      await loadCustomerByCode(currentCustomer.code);
    }
  }
}

async function adminDeleteCustomer(id, name) {
  if (!confirm(`Kunde "${name}" wirklich komplett löschen?`)) return;

  const { error } = await supabaseClient
    .from('customers')
    .delete()
    .eq('id', id);

  if (!error) {
    showToast(`Kunde ${name} gelöscht.`, 'success');
    await fetchAllCustomers();
  }
}
