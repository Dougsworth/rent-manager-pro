import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/services/payments', () => ({ createPayment: vi.fn() }));
vi.mock('@/services/notifications', () => ({ createNotification: vi.fn() }));
vi.mock('@/services/activityLog', () => ({ logActivity: vi.fn() }));

import { proofStoragePath, safeExtension } from '../paymentProofs';

describe('proofStoragePath', () => {
  it('uses the stored path when there is one', () => {
    expect(proofStoragePath({ storage_path: 'public/abc.jpg', image_url: 'ignored' })).toBe('public/abc.jpg');
  });
  it('recovers the path from an old public link', () => {
    expect(proofStoragePath({ image_url: 'https://x.supabase.co/storage/v1/object/public/payment-proofs/public/abc.png?t=1' })).toBe('public/abc.png');
  });
  it('treats a bare path in image_url as the path', () => {
    expect(proofStoragePath({ storage_path: null, image_url: 'abc.jpg' })).toBe('abc.jpg');
  });
  it('gives nothing for a link to somewhere else', () => {
    expect(proofStoragePath({ image_url: 'https://evil.example/x.jpg' })).toBeNull();
    expect(proofStoragePath({})).toBeNull();
  });
});

describe('safeExtension', () => {
  it('keeps a normal extension in lower case', () => {
    expect(safeExtension('Screenshot 2026.PNG')).toBe('png');
  });
  it('strips anything that is not a letter or digit, so a file name cannot change the storage path', () => {
    expect(safeExtension('proof.jp/../g')).toBe('g');
    expect(safeExtension('a.j%00pg')).toBe('j00pg');
  });
  it('falls back when there is no extension', () => {
    expect(safeExtension('screenshot')).toBe('jpg');
    expect(safeExtension('lease', 'pdf')).toBe('pdf');
  });
});
