import { describe, expect, it } from 'vitest';
import { distanceMetres, formatDistance, kindOf } from './nearbyPlaces';
import { isGoogleMapsLink, parseCoordinates } from './mapLink';

describe('project location helpers', () => {
  it('reads coordinates typed or from a Google Maps link', () => {
    expect(parseCoordinates('26.9124, 75.7873')).toMatchObject({ lat: 26.9124, lng: 75.7873 });
    expect(parseCoordinates('https://www.google.com/maps/place/X/@28.5355,77.391,17z/data=')).toMatchObject({ lat: 28.5355, lng: 77.391 });
    const hero = parseCoordinates('https://www.google.com/maps/place/Hero+Homes/@28.4837715,76.9918311,17z/data=!3m1!4b1!4m6!3m5!1s0x1:0x2!8m2!3d28.4837668!4d76.994406');
    expect(hero).toEqual({ lat: 28.4837668, lng: 76.994406, name: 'Hero Homes' });
    expect(isGoogleMapsLink('https://maps.app.goo.gl/WGrZQiCLyyT5T4RDA')).toBe(true);
    expect(isGoogleMapsLink('https://evil.example/maps')).toBe(false);
    expect(parseCoordinates('hello')).toBeNull();
    expect(parseCoordinates('120, 10')).toBeNull();
  });
  it('measures distance and groups places', () => {
    expect(Math.round(distanceMetres(28.6139, 77.209, 28.6139, 77.219))).toBeGreaterThan(900);
    expect(formatDistance(450)).toBe('450 m');
    expect(formatDistance(1500)).toBe('1.5 km');
    expect(kindOf({ amenity: 'hospital' })).toBe('hospital');
    expect(kindOf({ station: 'subway' })).toBe('transit');
    expect(kindOf({ shop: 'bakery' })).toBeNull();
  });
});
