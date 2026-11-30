import { afterEach, describe, expect, it, vi } from 'vitest';
import { duration, isExpired, timeToFinal } from './client';

describe('isExpired', () => {
  it('spots the ways an expired transaction is reported', () => {
    expect(isExpired(new Error('Transaction simulation failed: Blockhash not found'))).toBe(true);
    expect(isExpired('block height exceeded')).toBe(true);
    expect(isExpired(new Error('TransactionExpiredBlockheightExceededError'))).toBe(true);
    expect(isExpired(new Error('The transaction has expired'))).toBe(true);
  });
  it('leaves other failures alone', () => {
    expect(isExpired(new Error('You cancelled. Nothing changed.'))).toBe(false);
    expect(isExpired(new Error('insufficient funds'))).toBe(false);
    expect(isExpired(new Error('The order did not go through. Nothing was spent.'))).toBe(false);
  });
});

describe('duration', () => {
  it('reads like a person would say it', () => {
    expect(duration(420)).toBe('420 ms');
    expect(duration(999)).toBe('999 ms');
    expect(duration(1340)).toBe('1.3 s');
    expect(duration(12_600)).toBe('13 s');
  });
});

describe('timeToFinal', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  const rpc = (statuses: unknown[]) => {
    let i = 0;
    const fetchMock = vi.fn(async () => ({ json: async () => ({ result: { value: [statuses[Math.min(i++, statuses.length - 1)]] } }) }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  it('waits through processed and confirmed until finalized', async () => {
    const f = rpc([null, { confirmationStatus: 'processed' }, { confirmationStatus: 'confirmed' }, { confirmationStatus: 'finalized', slot: 1 }]);
    const ms = await timeToFinal('sig', performance.now());
    expect(ms).not.toBeNull();
    expect(ms!).toBeGreaterThanOrEqual(0);
    expect(f).toHaveBeenCalledTimes(4);
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body.method).toBe('getSignatureStatuses');
    expect(body.params[0]).toEqual(['sig']);
  });

  it('gives up on a failed transaction', async () => {
    rpc([{ confirmationStatus: 'confirmed', err: { InstructionError: [0, 'Custom'] } }]);
    expect(await timeToFinal('sig', performance.now())).toBeNull();
  });

  it('gives up when the time runs out', async () => {
    rpc([{ confirmationStatus: 'confirmed' }]);
    expect(await timeToFinal('sig', performance.now(), 250)).toBeNull();
  });

  it('keeps going when the RPC drops a request', async () => {
    let i = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      if (i++ === 0) throw new Error('network');
      return { json: async () => ({ result: { value: [{ confirmationStatus: 'finalized' }] } }) };
    }));
    expect(await timeToFinal('sig', performance.now())).not.toBeNull();
  });
});
