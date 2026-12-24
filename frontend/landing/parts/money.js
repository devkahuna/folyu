// The audit form. It asks for three things and saves them, and a person answers within 24 hours.
import { $, esc } from './ui.js';
export function audit(root) {
  const form = $('form', root), email = $('[name=email]', root), company = $('[name=company]', root), say = $('.a-err', root);
  const go = $('button.btn', form), field = { company, email, amount: $('[name=amount]', root) }; let busy = false;
  const wrong = (x, text) => { [company, email].forEach((f) => f.setAttribute('aria-invalid', String(x === f))); say.textContent = text; x?.focus(); };
  const send = async () => {
    if (busy) return;
    if (!company.value.trim()) return wrong(company, 'Add your company’s name so we know whose list it is.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) return wrong(email, 'That email address doesn’t look complete. Check it and try again.');
    wrong(null, ''); busy = true; go.setAttribute('aria-disabled', 'true');
    let result; try { result = await (await fetch('/api/leads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ company: company.value, email: email.value, amount: field.amount.value }) })).json(); } catch { result = { ok: false, problem: 'That didn’t reach us. Check your connection and try again.' }; }
    busy = false; go.removeAttribute('aria-disabled'); if (!result.ok) return wrong(field[result.field] ?? null, result.problem);
    const ok = $('.a-ok', root); ok.innerHTML = `<h3 tabindex="-1">Thanks. We’ve got it from here.</h3><p>A personal audit for ${esc(company.value.trim())} will reach ${esc(email.value.trim())} within 24 hours. We’ll reply first to ask for your overdue list.</p><button type="button" class="ib-link">Change my details</button>`;
    form.hidden = true; ok.hidden = false; $('h3', ok).focus(); $('button', ok).addEventListener('click', () => { ok.hidden = true; form.hidden = false; email.focus(); });
  };
  [company, email].forEach((x) => x.addEventListener('input', () => { if (x.getAttribute('aria-invalid') === 'true') { x.setAttribute('aria-invalid', 'false'); say.textContent = ''; } }));
  // a click handler rather than submit, because sandboxed previews block form submission. Pressing Enter in a field also lands here.
  go.addEventListener('click', (e) => { e.preventDefault(); send(); }); form.addEventListener('submit', (e) => e.preventDefault());
}
