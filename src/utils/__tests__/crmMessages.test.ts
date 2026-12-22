import { describe, expect, it } from 'vitest';
import { fillTemplate, websiteFormCode } from '../crmMessages';

describe('crm messages', () => {
  it('fills what is known and leaves a blank for the rest', () => {
    expect(fillTemplate('Hello {name}, visit on {date} - {agent}', { name: 'Asha', agent: ' Rohit ' })).toBe('Hello Asha, visit on ____ - Rohit');
  });
  it('builds a form that posts to the intake with the hidden robot field', () => {
    const code = websiteFormCode('https://x.example', 'public', 'crm_secret');
    expect(code).toContain("fetch('https://x.example/rest/v1/rpc/crm_intake'");
    expect(code).toContain("p_key: 'crm_secret'");
    expect(code).toContain('name="website_url"');
  });
});
