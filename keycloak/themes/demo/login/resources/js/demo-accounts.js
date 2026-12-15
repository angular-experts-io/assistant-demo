// Demo only: one click sign in with the seeded test users.
(() => {
  const accounts = [
    { username: 'anna', password: 'demo', name: 'Anna Muster' },
    { username: 'ben', password: 'demo', name: 'Ben Beispiel' },
  ];

  function render() {
    const form = document.getElementById('kc-form-login');
    if (!form || document.getElementById('demo-accounts')) return;

    const panel = document.createElement('section');
    panel.id = 'demo-accounts';
    panel.innerHTML = '<h2>Demo accounts</h2><p>Password for all accounts: <code>demo</code></p>';

    for (const account of accounts) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'demo-account';
      button.innerHTML = `<strong>${account.name}</strong><span>${account.username} / ${account.password}</span><em>Fill &amp; sign in →</em>`;
      button.addEventListener('click', () => {
        form.querySelector('#username').value = account.username;
        form.querySelector('#password').value = account.password;
        form.requestSubmit ? form.requestSubmit() : form.submit();
      });
      panel.appendChild(button);
    }
    form.parentElement.insertBefore(panel, form);
  }

  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', render) : render();
})();
