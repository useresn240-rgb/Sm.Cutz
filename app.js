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
// 2. START & NFC-SCAN PRÜFUNG
// ==========================================
window.addEventListener('DOMContentLoaded', async () => {
  const urlParams = new URLSearchParams(window.location.search);
  const scanParam = urlParams.get('scan');

  // Prüfen, ob über den echten NFC-Tag / QR-Code gescannt wurde
  if (scanParam === SECRET_SCAN_TOKEN) {
    pendingScan = true;
    // Parameter sofort aus der URL entfernen, damit Neuladen keinen 2. Stempel gibt
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  // Prüfen, ob der Kunde schon auf diesem Handy eingeloggt ist
  const savedCode = localStorage.getItem('smcutz_customer_code');
  if (savedCode) {
    await loadCustomerByCode(savedCode);
  } else if (pendingScan) {
    showToast('NFC-Tag erkannt! Bitte registriere dich kurz oder gib deinen Code ein, um deinen Stempel zu erhalten.', 'warning');
  }
});

// ==========================================
// 3. KUNDEN-LOGIN & REGISTRIERUNG
// ==========================================
function switchAuthTab(tab) {
  document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
  if (tab === 'login') {
    document.querySelectorAll('.tab-btn')[0].classList.add('active');
    document.getElementById('login-form').classList.remove('hidden');
    document.getElementById('register-form').classList.add('hidden');
  } else {
    document.querySelectorAll('.tab-btn')[1].classList.add('active');
    document.getElementById('login-form').classList.add('hidden');
    document.getElementById('register-form').classList.remove('hidden');
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const nameInput = document.getElementById('reg-name').value.trim();
  if (!nameInput) return;

  // Zufälligen Code generieren (z.B. SM-4821)
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  const newCode = `SM-${randomNum}`;

  const { data, error } = await supabaseClient
    .from('customers')
    .insert([{ name: nameInput, code: newCode, stamps: 0, free_cuts: 0 }])
    .select()
    .single();

  if (error) {
    showToast('Fehler bei der Registrierung. Bitte nochmal versuchen.');
    return;
  }

  localStorage.setItem('smcutz_customer_code', data.code);
  currentCustomer = data;
  showToast(`Willkommen ${data.name}! Notiere dir deinen Code: ${data.code}`, 'success');
  await checkAndApplyPendingScan();
  renderCustomerCard();
}

async function handleLogin(e) {
  e.preventDefault();
  const codeInput = document.getElementById('login-code').value.trim().toUpperCase();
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
      showToast('Code nicht gefunden. Bitte überprüfe deine Eingabe.');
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

  // Anti-Cheat: Prüfen, ob in den letzten 12 Stunden schon gescannt wurde
  if (currentCustomer.last_scan) {
    const lastScanTime = new Date(currentCustomer.last_scan).getTime();
    const now = Date.now();
    const hoursPassed = (now - lastScanTime) / (1000 * 60 * 60);

    if (hoursPassed < 12) {
      showToast('Du hast heute bereits einen Stempel gesammelt!', 'warning');
      return;
    }
  }

  // +1 Stempel vergeben
  let newStamps = currentCustomer.stamps + 1;
  let newFreeCuts = currentCustomer.free_cuts;
  let message = '+1 Stempel erfolgreich gesammelt!';

  // Prüfen ob 8 Schnitte voll sind -> 1 Free Cut gutschreiben & Zähler auf 0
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

  document.getElementById('auth-section').classList.add('hidden');
  document.getElementById('card-section').classList.remove('hidden');

  document.getElementById('customer-name').textContent = `Hey, ${currentCustomer.name}`;
  document.getElementById('customer-code').textContent = currentCustomer.code;
  document.getElementById('freecut-count').textContent = currentCustomer.free_cuts;
  document.getElementById('stamp-progress-text').textContent = `${currentCustomer.stamps} / 8 Schnitte`;

  const grid = document.getElementById('stamps-grid');
  grid.innerHTML = '';

  for (let i = 1; i <= 8; i++) {
    const div = document.createElement('div');
    div.className = 'stamp-circle';

    if (i <= currentCustomer.stamps) {
      div.classList.add('filled');
      div.innerHTML = '✂️';
    } else if (i === 8) {
      div.classList.add('reward-slot');
      div.innerHTML = 'FREE';
    } else {
      div.textContent = i;
    }
    grid.appendChild(div);
  }
}

function logoutCustomer() {
  localStorage.removeItem('smcutz_customer_code');
  currentCustomer = null;
  document.getElementById('card-section').classList.add('hidden');
  document.getElementById('auth-section').classList.remove('hidden');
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
  }, 5000);
}

// ==========================================
// 6. ADMIN-PANEL
// ==========================================
function openAdminModal() {
  if (sessionStorage.getItem('smcutz_admin') === 'true') {
    openAdminDashboard();
  } else {
    document.getElementById('admin-login-modal').classList.remove('hidden');
  }
}

function closeAdminModal() {
  document.getElementById('admin-login-modal').classList.add('hidden');
}

function handleAdminLogin(e) {
  e.preventDefault();
  const pw = document.getElementById('admin-password').value;
  if (pw === ADMIN_PASSWORD) {
    sessionStorage.setItem('smcutz_admin', 'true');
    closeAdminModal();
    openAdminDashboard();
  } else {
    alert('Falsches Passwort!');
  }
}

async function openAdminDashboard() {
  document.getElementById('admin-dashboard-modal').classList.remove('hidden');
  
  // Geheimen NFC-Link automatisch aus aktueller Domain zusammenbauen
  const baseUrl = window.location.origin + window.location.pathname;
  document.getElementById('secret-nfc-url').value = `${baseUrl}?scan=${SECRET_SCAN_TOKEN}`;

  await fetchAllCustomers();
}

function closeAdminDashboard() {
  document.getElementById('admin-dashboard-modal').classList.add('hidden');
}

function copyNfcLink() {
  const input = document.getElementById('secret-nfc-url');
  input.select();
  navigator.clipboard.writeText(input.value);
  showToast('Geheimer NFC-Link kopiert!', 'success');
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
  const list = document.getElementById('admin-customer-list');
  const query = document.getElementById('admin-search').value.toLowerCase();

  const filtered = allCustomers.filter(c =>
    c.name.toLowerCase().includes(query) || c.code.toLowerCase().includes(query)
  );

  if (filtered.length === 0) {
    list.innerHTML = '<p class="muted-text">Keine Kunden gefunden.</p>';
    return;
  }

  list.innerHTML = filtered.map(c => `
    <div class="admin-customer-card">
      <div class="admin-cust-top">
        <strong>${c.name}</strong>
        <span class="badge badge-gray">${c.code}</span>
      </div>
      <div class="admin-cust-stats">
        <span>Stempel: <strong>${c.stamps} / 8</strong></span>
        <span>Free Cuts: <strong>${c.free_cuts}</strong></span>
      </div>
      <div class="admin-actions">
        <button class="btn-sm add" onclick="adminUpdateCustomer('${c.id}', 1, 0)">+1 Stempel</button>
        <button class="btn-sm" onclick="adminUpdateCustomer('${c.id}', -1, 0)">-1 Stempel</button>
        <button class="btn-sm redeem" onclick="adminUpdateCustomer('${c.id}', 0, -1)">Free Cut einlösen</button>
        <button class="btn-sm" onclick="adminUpdateCustomer('${c.id}', 0, 1)">+1 Free Cut</button>
        <button class="btn-sm danger" onclick="adminDeleteCustomer('${c.id}', '${c.name}')">Löschen</button>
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
    alert('Kunde hat keine Free Cuts zum Einlösen!');
    return;
  }

  // Wenn Admin auf 8 Stempel erhöht -> automatisch in 1 Free Cut umwandeln
  if (newStamps >= 8) {
    newStamps = 0;
    newFreeCuts += 1;
  }

  const { error } = await supabaseClient
    .from('customers')
    .update({ stamps: newStamps, free_cuts: newFreeCuts })
    .eq('id', id);

  if (!error) {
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
    await fetchAllCustomers();
  }
}
