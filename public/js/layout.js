// Page chrome: mobile nav toggle + inline weekly digest signup

(function () {
  const toggle = document.querySelector('.cx-nav-toggle');
  const menu = document.querySelector('.cx-nav-menu');
  if (toggle && menu) {
    toggle.addEventListener('click', () => {
      const open = menu.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
})();

// Inline digest: collect the email here, then open the full preferences form
// (name, job title, company, emirates, industries are required for personalised alerts).
function startDigestSignup(e) {
  e.preventDefault();
  const input = document.getElementById('digest-email');
  const email = input ? input.value.trim() : '';
  openLoginModal();
  const modalEmail = document.getElementById('login-email');
  if (modalEmail && email) modalEmail.value = email;
  const nameField = document.getElementById('login-name');
  if (nameField) setTimeout(() => nameField.focus(), 50);
}

window.startDigestSignup = startDigestSignup;
