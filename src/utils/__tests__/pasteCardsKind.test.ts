import { describe, expect, it } from 'vitest';
import { barPercents, cardKind } from '../../components/shared/pasteCardsKind';

describe('pasted cards: which drawing', () => {
  it('counts with percentages become bars as long as the count', () => {
    const titles = ['100 Enquiries', '60 Connected', '30 Qualified', '15 Site Visits', '6 Negotiations', '3 Bookings'];
    const details = ['100%', '60%', '50% of connected', '50% of qualified', '40% of visits', '50% of negotiations'];
    expect(cardKind(titles, details)).toBe('bars');
    expect(barPercents(titles, details)).toEqual([100, 60, 30, 15, 6, 3]);
  });

  it('plain percentages are the bar length themselves', () => {
    expect(barPercents(['Location', 'Price'], ['40%', '25 %'])).toEqual([40, 25]);
  });

  it('capital stage names become a funnel', () => {
    expect(cardKind(['NEW LEADS', 'QUALIFIED LEADS', 'MEETINGS / SITE VISITS'], ['a', 'b', 'c'])).toBe('funnel');
  });

  it('numbered steps stay a flow box, even when they mention a percentage', () => {
    expect(cardKind(['1. Quality Leads', '2. Bookings'], ['Find buyers', 'Convert 10%'])).toBe('flow');
    expect(cardKind(['1. Call', '2. Meet'], ['50%', '20%'])).toBe('bars');
  });

  it('two capital cards or ordinary titles are not a funnel', () => {
    expect(cardKind(['HOT', 'COLD'], ['a', 'b'])).toBe('flow');
    expect(cardKind(['Location', 'Price', 'Builder'], ['a', 'b', 'c'])).toBe('flow');
  });
});
