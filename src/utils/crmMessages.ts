// Ready WhatsApp / email messages and the website form code. The app only opens them; the person sends.

export type MessageValues = Partial<Record<'name' | 'project' | 'configuration' | 'date' | 'time' | 'place' | 'link' | 'agent' | 'company', string>>;

/** {name}, {project} ... are replaced; anything unknown or empty becomes a blank line to fill in before sending. */
export const fillTemplate = (text: string, values: MessageValues) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => values[key as keyof MessageValues]?.trim() || '____');

const attr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** A ready enquiry form a website person can paste into a page. */
export function websiteFormCode(url: string, publicKey: string, companyKey: string): string {
  return `<form id="crm-enquiry">
  <input name="name" placeholder="Your name" required>
  <input name="mobile" placeholder="Mobile number" required>
  <input name="project" placeholder="Project you are interested in">
  <textarea name="message" placeholder="Message"></textarea>
  <input name="website_url" tabindex="-1" autocomplete="off" style="display:none">
  <button type="submit">Send enquiry</button>
  <p role="status"></p>
</form>
<script>
document.getElementById('crm-enquiry').addEventListener('submit', async function (e) {
  e.preventDefault();
  var form = e.target, note = form.querySelector('p');
  var res = await fetch('${attr(url)}/rest/v1/rpc/crm_intake', {
    method: 'POST',
    headers: { apikey: '${attr(publicKey)}', 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_key: '${attr(companyKey)}', p: Object.fromEntries(new FormData(form)) })
  });
  var answer = await res.json();
  note.textContent = answer.ok ? 'Thank you. We will call you soon.' : (answer.error || 'Please try again.');
  if (answer.ok) form.reset();
});
</script>`;
}
