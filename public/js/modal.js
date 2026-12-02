// Modal System

// Date-only helpers: event dates are "YYYY-MM-DD" (no times in the data), so never let the
// browser treat them as UTC midnight (that showed fake times like "4:00 AM" before).
function cxParseDay(d) {
  const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
function cxIcsDay(date) {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
}
// All-day calendar entries end on the day AFTER the last day (exclusive end)
function cxCalendarRange(event) {
  const start = cxParseDay(event.start_date);
  if (!start) return null;
  const last = cxParseDay(event.end_date) || start;
  const endExclusive = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
  return { start: cxIcsDay(start), end: cxIcsDay(endExclusive) };
}

// Conferix's own event page (go.js) — share this rather than the organizer's link
function cxEventPageUrl(event) {
  // Prefer the static event page (indexable); fall back to go.js
  if (event.slug) {
    try { return new URL(`events/${event.slug}/`, document.baseURI).toString(); } catch { /* fall through */ }
  }
  try { return new URL(`.netlify/functions/go?id=${encodeURIComponent(event.id)}`, document.baseURI).toString(); }
  catch { return event.registration_url || location.href; }
}

function buildGoogleCalendarUrl(event) {
  const range = cxCalendarRange(event);
  const title = encodeURIComponent(event.title || '');
  const location = encodeURIComponent([event.venue_name, event.city].filter(Boolean).join(', '));
  const details = encodeURIComponent(
    (event.description ? event.description.substring(0, 500) + '\n\n' : '') +
    'Details: ' + cxEventPageUrl(event)
  );
  const dates = range ? `&dates=${range.start}/${range.end}` : '';
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}${dates}&location=${location}&details=${details}`;
}

function downloadICS(event) {
  const range = cxCalendarRange(event);
  if (!range) return;
  const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
  const location = [event.venue_name, event.city].filter(Boolean).join(', ');
  const pageUrl = cxEventPageUrl(event);
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Conferix//Events//EN',
    'BEGIN:VEVENT',
    `UID:${event.id || Date.now()}@conferix.com`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
    `DTSTART;VALUE=DATE:${range.start}`,
    `DTEND;VALUE=DATE:${range.end}`,
    `SUMMARY:${esc(event.title)}`,
    `LOCATION:${esc(location)}`,
    `DESCRIPTION:${esc((event.description || '').substring(0, 500))}${event.description ? '\\n\\n' : ''}Details: ${pageUrl}`,
    `URL:${pageUrl}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = (event.title || 'event').replace(/[^a-z0-9]/gi, '_') + '.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function openEventModal(event) {
  const modal = document.getElementById('event-modal');
  const body = document.getElementById('modal-body');
  if (!modal || !body) return;

  body.innerHTML = buildEventModalContent(event);
  modal.classList.add('active');
  document.body.style.overflow = 'hidden';
  document.addEventListener('keydown', handleEscapeKey);
}

function closeEventModal() {
  const modal = document.getElementById('event-modal');
  if (modal) {
    modal.classList.remove('active');
    document.body.style.overflow = '';
    document.removeEventListener('keydown', handleEscapeKey);
  }
}

function cxModalDates(event) {
  const s = cxParseDay(event.start_date);
  if (!s) return 'Date TBA';
  const e = cxParseDay(event.end_date);
  const full = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' };
  if (!e || e.getTime() === s.getTime()) return s.toLocaleDateString('en-US', full);
  const noYear = { weekday: 'short', month: 'short', day: 'numeric' };
  return `${s.toLocaleDateString('en-US', s.getFullYear() === e.getFullYear() ? noYear : full)} – ${e.toLocaleDateString('en-US', full)}`;
}

const CX_ICONS = {
  date: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></svg>',
  venue: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M12 14v4M10 16h4"/></svg>',
  linkedin: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4.98 3.5A2.5 2.5 0 1 1 5 8.5a2.5 2.5 0 0 1-.02-5zM3 9.75h4V21H3zM9.5 9.75h3.8v1.6h.06c.53-1 1.83-2.05 3.77-2.05 4.03 0 4.77 2.65 4.77 6.1V21h-4v-5c0-1.2-.02-2.73-1.66-2.73-1.67 0-1.93 1.3-1.93 2.64V21h-4z"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.78zm-1.08 16.2h1.7L7.4 4.73H5.58z"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2a9.9 9.9 0 0 0-8.5 15l-1.4 5.1 5.24-1.37A9.9 9.9 0 1 0 12.04 2zm0 18.1a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.1.82.83-3.03-.2-.31a8.2 8.2 0 1 1 6.95 3.85zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.56.12-.16.25-.64.8-.79.97-.14.16-.29.18-.54.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.72-1.33.08-.16.04-.3-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.41-.56-.42h-.48a.92.92 0 0 0-.66.31 2.8 2.8 0 0 0-.87 2.07 4.85 4.85 0 0 0 1.02 2.58 11.1 11.1 0 0 0 4.25 3.75c1.58.68 2.2.74 2.99.62.48-.07 1.46-.6 1.67-1.18.2-.58.2-1.07.14-1.18-.06-.1-.22-.16-.47-.29z"/></svg>',
};

function cxMetaTile(icon, label, main, sub) {
  return `
    <div class="cxm-tile">
      <span class="cxm-icon" aria-hidden="true">${CX_ICONS[icon]}</span>
      <div>
        <p class="cxm-label">${label}</p>
        <p class="cxm-value">${main}</p>
        ${sub ? `<p class="cxm-sub">${sub}</p>` : ''}
      </div>
    </div>`;
}

function buildEventModalContent(event) {
  const isUSA = /\/usa\//.test(document.baseURI);
  const regionFallback = isUSA ? 'United States' : 'UAE';
  const pill = typeof getIndustryPill === 'function' ? getIndustryPill(event.industry) : { label: event.industry || 'General', cls: 'general' };
  const pageUrl = cxEventPageUrl(event);
  const shareText = `${event.title} — on Conferix`;

  const venueMain = event.venue_name || event.city || regionFallback;
  let venueSub = event.city || '';
  if (event.venue_address && event.venue_address.startsWith(venueMain)) {
    venueSub = event.venue_address.slice(venueMain.length).replace(/^[,\s]+/, '') || venueSub;
  } else if (event.venue_address && event.venue_address !== venueMain) {
    venueSub = event.venue_address;
  }
  if (venueSub === venueMain) venueSub = '';

  const showOrganizer = event.organizer && event.organizer !== event.source;
  const regUrl = event.registration_url || '';
  const calData = JSON.stringify({
    id: event.id, slug: event.slug, title: event.title, start_date: event.start_date, end_date: event.end_date,
    venue_name: event.venue_name, city: event.city, description: event.description,
  }).replace(/'/g, '&#39;');

  return `
    <div class="cxm">
      <div class="cxm-badges">
        <span class="cx-pill cx-pill--${pill.cls}">${escapeHtml(pill.label)}</span>
        ${event.is_free ? '<span class="cxm-badge cxm-badge--free">Free event</span>' : ''}
        ${event.source ? `<span class="cxm-badge">via ${escapeHtml(event.source)}</span>` : ''}
      </div>

      <h2 class="cxm-title">${escapeHtml(event.title)}</h2>
      ${showOrganizer ? `<p class="cxm-org">By ${escapeHtml(event.organizer)}</p>` : ''}

      <div class="cxm-grid">
        ${cxMetaTile('date', 'Date', escapeHtml(cxModalDates(event)))}
        ${cxMetaTile('venue', 'Venue', escapeHtml(venueMain), escapeHtml(venueSub))}
      </div>

      ${regUrl ? `
      <a class="cxm-book" href="${escapeHtml(regUrl)}" target="_blank" rel="noopener noreferrer"
         onclick="if (typeof handleBooking === 'function') { event.preventDefault(); handleBooking('${escapeHtml(event.id || '')}', this.href); }">
        ${event.is_free ? 'Register for Free' : 'Book Now'} <span aria-hidden="true">&rarr;</span>
      </a>
      <p class="cxm-note">Opens the organizer's registration page</p>` : ''}

      <div class="cxm-actions">
        <a class="cxm-btn" href="${buildGoogleCalendarUrl(event)}" target="_blank" rel="noopener">${CX_ICONS.cal}<span>Google</span></a>
        <button type="button" class="cxm-btn" onclick='downloadICS(${calData})'>${CX_ICONS.cal}<span>Outlook / Apple</span></button>
        <span class="cxm-divider" aria-hidden="true"></span>
        <a class="cxm-btn cxm-icon-btn" href="https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(pageUrl)}" target="_blank" rel="noopener" aria-label="Share on LinkedIn" title="Share on LinkedIn">${CX_ICONS.linkedin}</a>
        <a class="cxm-btn cxm-icon-btn" href="https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(pageUrl)}" target="_blank" rel="noopener" aria-label="Share on X" title="Share on X">${CX_ICONS.x}</a>
        <a class="cxm-btn cxm-icon-btn" href="https://wa.me/?text=${encodeURIComponent(shareText + ' ' + pageUrl)}" target="_blank" rel="noopener" aria-label="Share on WhatsApp" title="Share on WhatsApp">${CX_ICONS.whatsapp}</a>
      </div>
    </div>
  `;
}

function openLoginModal() {
  const modal = document.getElementById('login-modal');
  if (modal) {
    modal.style.display = 'block';
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    setupChipToggle('modal-city-prefs', 'modal-city');
    setupChipToggle('modal-industry-prefs', 'modal-industry');
  }
}

function closeLoginModal() {
  const modal = document.getElementById('login-modal');
  if (modal) {
    modal.classList.remove('active');
    modal.style.display = 'none';
    document.body.style.overflow = '';
  }
}

function openQuickLoginModal() {
  const modal = document.getElementById('quick-login-modal');
  if (modal) {
    modal.style.display = 'block';
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
  }
}

function closeQuickLoginModal() {
  const modal = document.getElementById('quick-login-modal');
  if (modal) {
    modal.classList.remove('active');
    modal.style.display = 'none';
    document.body.style.overflow = '';
  }
}

async function handleQuickLogin(e) {
  e.preventDefault();
  const email = document.getElementById('quick-login-email').value.trim();
  const msgEl = document.getElementById('quick-login-message');
  if (!email) return;

  try {
    const res = await fetch('.netlify/functions/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, login_only: true }),
    });
    const data = await res.json();

    if (data.success && data.user) {
      saveUser({ first_name: data.user.first_name, email });
      updateAuthUI({ first_name: data.user.first_name, email });
      if (msgEl) { msgEl.className = 'message success'; msgEl.textContent = 'Welcome back!'; }
      setTimeout(closeQuickLoginModal, 1500);
    } else {
      if (msgEl) { msgEl.className = 'message error'; msgEl.textContent = data.error || 'No account found. Please sign up first.'; }
    }
  } catch (err) {
    if (msgEl) { msgEl.className = 'message error'; msgEl.textContent = 'Something went wrong. Please try again.'; }
  }
}

function updateAuthUI(user) {
  const loginBtn = document.getElementById('login-btn');
  const signupBtn = document.getElementById('signup-btn');

  if (user) {
    if (loginBtn) {
      loginBtn.textContent = 'Hi, ' + (user.first_name || 'User');
      loginBtn.onclick = () => {
        if (confirm('Hi ' + (user.first_name || '') + '!\n\nWould you like to logout?')) {
          removeUser();
          updateAuthUI(null);
        }
      };
    }
    if (signupBtn) signupBtn.style.display = 'none';
  } else {
    if (loginBtn) {
      loginBtn.textContent = 'Log In';
      loginBtn.onclick = openQuickLoginModal;
    }
    if (signupBtn) {
      signupBtn.style.display = '';
      signupBtn.onclick = openLoginModal;
    }
  }
}

// Chip toggle: selecting specific chips unchecks "All", unchecking all re-checks "All"
function setupChipToggle(containerId, inputName) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const checkboxes = container.querySelectorAll(`input[name="${inputName}"]`);
  const allChip = container.querySelector(`input[name="${inputName}"][value=""]`);

  checkboxes.forEach(cb => {
    cb.addEventListener('change', () => {
      if (cb === allChip) {
        // "All" was clicked — uncheck all specifics
        if (cb.checked) {
          checkboxes.forEach(c => { if (c !== allChip) c.checked = false; });
        } else {
          // Can't uncheck "All" by itself — re-check it
          cb.checked = true;
        }
      } else {
        // A specific chip was toggled
        const anySpecific = Array.from(checkboxes).some(c => c !== allChip && c.checked);
        if (anySpecific) {
          allChip.checked = false;
        } else {
          allChip.checked = true;
        }
      }
    });
  });
}

// Gather checked chip values as comma-separated string (empty = all)
function getChipValues(inputName) {
  const checkboxes = document.querySelectorAll(`input[name="${inputName}"]:checked`);
  const values = Array.from(checkboxes).map(cb => cb.value).filter(v => v !== '');
  return values.join(', ');
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const name = document.getElementById('login-name').value.trim();
  const email = document.getElementById('login-email').value.trim();
  const job_title = document.getElementById('login-job-title').value.trim();
  const company = document.getElementById('login-company').value.trim();
  const cities = getChipValues('modal-city');
  const industries = getChipValues('modal-industry');
  const msgEl = document.getElementById('login-message');

  // Save locally and update UI
  saveUser({ first_name: name, email: email });
  updateAuthUI({ first_name: name, email: email });

  // POST to subscribe endpoint
  try {
    const res = await fetch('.netlify/functions/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, first_name: name, job_title, company, cities, industries }),
    });
    const data = await res.json();
    if (data.success) {
      if (msgEl) {
        msgEl.className = 'message success';
        msgEl.textContent = data.message;
      }
      setTimeout(closeLoginModal, 1500);
    } else {
      throw new Error(data.error || 'Subscription failed');
    }
  } catch (err) {
    console.warn('Subscribe API not available:', err.message);
    // Still close modal — local save succeeded
    if (msgEl) {
      msgEl.className = 'message success';
      msgEl.textContent = 'Welcome! Alerts will activate once deployed.';
    }
    setTimeout(closeLoginModal, 1500);
  }
}

function handleEscapeKey(e) {
  if (e.key === 'Escape') {
    closeEventModal();
    closeLoginModal();
    closeQuickLoginModal();
  }
}
