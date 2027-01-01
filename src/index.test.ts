import { describe, expect, test } from 'vitest';
import { CBOR } from '@cbortech/cbor';
import { CborByteString } from '@cbortech/cbor/ast';
import { CborHashExt, hash } from './index';

const SHA1_FOO = '0beec7b5ea3f0fdbc95d0dd47f3c5bc275da8a33';
const SHA256_64_FOO = '2c26b46b68ffc68f';
const SHA256_FOO =
  '2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae';
const SHA512_256_FOO =
  'd58042e6aa5a335e03ad576c6a9e43b41591bfd2077f72dec9df7930e492055d';
const SHAKE128_32_FOO =
  'f84e95cb5fbd2038863ab27d3cdeac295ad2d4ab96ad1f4b070c0bf36078ef08';
const SHA384_FOO =
  '98c11ffdfdd540676b1a137cb1a22b2a70350c9a44171d6b1180c6be5cbb2ee3f79d532c8a1dd9ef2e8e08e752a3babb';
const SHA512_FOO =
  'f7fbba6e0636f890e56fbbf3283e524c6fa3204ae298382d624741d0dc6638326e282c41be5e4254d8820772c5518a2c5a8c0c7f7eda19594a7eb539453e1ed7';
const SHAKE256_64_FOO =
  '1af97f7818a28edfdfce5ec66dbdc7e871813816d7d585fe1f12475ded5b6502b7723b74e2ee36f2651a10a8eaca72aa9148c3c761aaceac8f6d6cc64381ed39';

const cbor = new CBOR({ extensions: [hash] });

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    out[i / 2] = Number.parseInt(hex.slice(i, i + 2), 16);
  }
  return out;
}

describe("hash — hash'...'", () => {
  test("hash'foo' produces a SHA-256 byte string", () => {
    const value = cbor.fromCDN("hash'foo'");

    expect(value).toBeInstanceOf(CborHashExt);
    expect(value).toBeInstanceOf(CborByteString);
    expect((value as CborByteString).value).toEqual(fromHex(SHA256_FOO));
    expect(value.toCDN()).toBe("hash'foo'");
  });

  test('raw app-string form is accepted', () => {
    const value = cbor.fromCDN('hash`foo`');

    expect(value).toBeInstanceOf(CborHashExt);
    expect((value as CborByteString).value).toEqual(fromHex(SHA256_FOO));
    expect(value.toCDN()).toBe("hash'foo'");
  });

  test('appPrefix:false falls back to plain byte-string notation', () => {
    const value = cbor.fromCDN("hash'foo'");

    expect(value.toCDN({ appPrefix: false })).toBe(`h'${SHA256_FOO}'`);
  });

  test("hash'' hashes empty input", () => {
    const value = cbor.fromCDN("hash''");
    const expected =
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

    expect((value as CborByteString).value).toEqual(fromHex(expected));
  });
});

describe('hash — app-sequence form', () => {
  test("hash<<'foo'>> uses default SHA-256 over byte-string input", () => {
    const value = cbor.fromCDN("hash<<'foo'>>");

    expect((value as CborByteString).value).toEqual(fromHex(SHA256_FOO));
    expect(value.toCDN()).toBe("hash<<'foo'>>");
  });

  test('hash<<"foo">> normalizes text input to hash string form', () => {
    const value = cbor.fromCDN('hash<<"foo">>');

    expect((value as CborByteString).value).toEqual(fromHex(SHA256_FOO));
    expect(value.toCDN()).toBe("hash'foo'");
  });

  test("hash<<h'0102', -16>> hashes raw bytes", () => {
    const value = cbor.fromCDN("hash<<h'0102', -16>>");
    const expected =
      'a12871fee210fb8619291eaea194581cbd2531e4b23759d225f6806923f63222';

    expect((value as CborByteString).value).toEqual(fromHex(expected));
    expect(value.toCDN()).toBe("hash<<h'0102'>>");
  });
});

describe('hash — COSE algorithms', () => {
  test.each([
    [-14, 'SHA-1', SHA1_FOO, 20],
    [-15, 'SHA-256/64', SHA256_64_FOO, 8],
    [-16, 'SHA-256', SHA256_FOO, 32],
    [-17, 'SHA-512/256', SHA512_256_FOO, 32],
    [-18, 'SHAKE128', SHAKE128_32_FOO, 32],
    [-43, 'SHA-384', SHA384_FOO, 48],
    [-44, 'SHA-512', SHA512_FOO, 64],
    [-45, 'SHAKE256', SHAKE256_64_FOO, 64],
  ])('supports %s / %s', (id, name, expected, length) => {
    const byId = cbor.fromCDN(`hash<<'foo', ${id}>>`);
    const byName = cbor.fromCDN(`hash<<'foo', "${name}">>`);

    expect((byId as CborByteString).value).toEqual(fromHex(expected));
    expect((byName as CborByteString).value).toEqual(fromHex(expected));
    expect((byId as CborByteString).value).toHaveLength(length);
  });

  test('non-default algorithms serialize with the registered COSE name', () => {
    const value = cbor.fromCDN('hash<<"foo", -44>>');

    expect(value.toCDN()).toBe('hash<<\'foo\', "SHA-512">>');
  });

  test('explicit default algorithm is omitted for text input', () => {
    const value = cbor.fromCDN('hash<<"foo", "SHA-256">>');

    expect(value.toCDN()).toBe("hash'foo'");
  });

  test('explicit default algorithm ID is omitted for text input', () => {
    const value = cbor.fromCDN('hash<<"foo", -16>>');

    expect(value.toCDN()).toBe("hash'foo'");
  });
});

describe('hash — serialization options', () => {
  test('explicit default algorithm ID is omitted for byte-string input', () => {
    const value = cbor.fromCDN("hash<<'foo', -16>>");

    expect(value.toCDN()).toBe("hash<<'foo'>>");
  });

  test('printable byte-string input stays in sqstr notation by default', () => {
    const value = cbor.fromCDN("hash<<'foo', -44>>");

    expect(value.toCDN()).toBe('hash<<\'foo\', "SHA-512">>');
  });

  test('binary byte-string input stays in hex notation by default', () => {
    const value = cbor.fromCDN("hash<<h'0102', -44>>");

    expect(value.toCDN()).toBe('hash<<h\'0102\', "SHA-512">>');
  });

  test("sqstr:none serializes byte-string input as h'...'", () => {
    const value = cbor.fromCDN("hash<<'foo'>>");

    expect(value.toCDN({ sqstr: 'none' })).toBe("hash<<h'666f6f'>>");
  });

  test('bstrEncoding controls byte-string input notation', () => {
    const value = cbor.fromCDN("hash<<h'0102', -44>>");

    expect(value.toCDN({ bstrEncoding: 'base64' })).toBe(
      'hash<<b64\'AQI\', "SHA-512">>'
    );
  });
});

describe('hash — encoding indicators', () => {
  test.each(["hash'foo'_1", "hash<<'foo'>>_2", 'hash<<\'foo\', "SHA-512">>_1'])(
    '%s keeps its indicator, and so its CBOR encoding',
    (source) => {
      const value = cbor.fromCDN(source);

      expect(value.toCDN()).toBe(source);
      expect(cbor.fromCDN(value.toCDN()).toCBOR()).toEqual(value.toCBOR());
    }
  );

  test("encodingIndicators:'never' drops it", () => {
    const value = cbor.fromCDN("hash'foo'_1");

    expect(value.toCDN({ encodingIndicators: 'never' })).toBe("hash'foo'");
  });

  test.each([
    ["hash'foo'", "hash'foo'_0"],
    ["hash'foo'_1", "hash'foo'_1"],
    ['hash<<"foo", -15>>', 'hash<<\'foo\', "SHA-256/64">>_i'],
  ])("encodingIndicators:'always' writes %s as %s", (source, expected) => {
    const value = cbor.fromCDN(source);

    expect(value.toCDN({ encodingIndicators: 'always' })).toBe(expected);
  });
});

describe('hash — preserveAppPrefix', () => {
  test.each([
    'hash`foo`',
    'hash<<"foo">>',
    "hash<<b64'AQI', -16>>",
    "hash<<'foo', -44>>_1",
    "hash<< /data/ 'foo', /SHA-512/ -44 >>",
  ])('keeps %s', (source) => {
    const value = cbor.fromCDN(source);

    expect(value).toBeInstanceOf(CborHashExt);
    expect(value.toCDN({ preserveAppPrefix: true })).toBe(source);
  });

  test('encodingIndicators applies to the kept source', () => {
    const value = cbor.fromCDN('hash`foo`_1');

    expect(
      value.toCDN({ preserveAppPrefix: true, encodingIndicators: 'never' })
    ).toBe('hash`foo`');
  });

  test('appPrefix:false goes first', () => {
    const value = cbor.fromCDN('hash`foo`');

    expect(value.toCDN({ preserveAppPrefix: true, appPrefix: false })).toBe(
      `h'${SHA256_FOO}'`
    );
  });

  test('a source of several lines is not kept in single-line output', () => {
    const source = "hash<<\n  'foo'\n>>";
    const value = cbor.fromCDN(source);

    expect(value.toCDN({ preserveAppPrefix: true })).toBe("hash<<'foo'>>");
    expect(value.toCDN({ preserveAppPrefix: true, indent: 2 })).toBe(source);
  });
});

describe('hash — input that needs care', () => {
  const read = (source: string) =>
    (cbor.fromCDN(source) as CborByteString).value;

  test.each([
    ["hash<<h'efbbbf666f6f'>>", undefined],
    ["hash<<h'efbbbf0102'>>", 'string'],
    ["hash<<h'efbbbf0102'>>", 'none'],
    ['hash<<"\\ufefffoo">>', undefined],
  ] as const)('a BOM is kept: %s, sqstr: %s', (source, sqstr) => {
    const value = cbor.fromCDN(source) as CborByteString;

    expect(read(value.toCDN({ sqstr }))).toEqual(value.value);
  });

  test('special characters are escaped', () => {
    const value = cbor.fromCDN(
      String.raw`hash<<"'\\\n\r\t\u0000\u007f\u200b\u2028é😀">>`
    ) as CborByteString;
    const text = value.toCDN();

    expect(text).toBe(String.raw`hash'\'\\\n\r\t\u0000\u007f\u200b\u2028é😀'`);
    expect(read(text)).toEqual(value.value);
  });

  test.each([
    ['base64', "b64'-_8'", "b64'+/8'"],
    ['base64url', "b64'-_8'", "b64'-_8'"],
  ] as const)('bstrEncoding:%s', (bstrEncoding, input, expected) => {
    const value = cbor.fromCDN(`hash<<${input}>>`) as CborByteString;
    const text = value.toCDN({ bstrEncoding });

    expect(text).toBe(`hash<<${expected}>>`);
    expect(read(text)).toEqual(value.value);
  });
});

describe('hash — changes after parsing', () => {
  test.each([undefined, { preserveAppPrefix: true }])(
    "changed bytes are written as h'...' (%o)",
    (options) => {
      const value = cbor.fromCDN("hash'foo'") as CborByteString;
      value.value[0] = 0;

      expect(value.toCDN(options)).toBe(`h'00${SHA256_FOO.slice(2)}'`);
    }
  );

  test('a changed input is not shown for the old hash', () => {
    const input = new CborByteString(Uint8Array.of(1, 2));
    const value = hash.parseAppSequence!('hash', [input]) as CborByteString;
    expect(value.toCDN()).toBe("hash<<h'0102'>>");

    input.value[0] = 9;

    expect(value.toCDN()).toBe(value.toCDN({ appPrefix: false }));
  });
});

describe('hash — CBOR round-trip', () => {
  test('encoded hash output decodes as the same byte string', () => {
    const encoded = cbor.fromCDN("hash'foo'").toCBOR();
    const decoded = cbor.fromCBOR(encoded);

    expect(decoded).toBeInstanceOf(CborByteString);
    expect((decoded as CborByteString).value).toEqual(fromHex(SHA256_FOO));
  });
});

describe('hash — invalid input', () => {
  test('uppercase HASH prefix is not claimed by this extension', () => {
    const value = cbor.fromCDN("HASH'foo'");

    expect(value).not.toBeInstanceOf(CborHashExt);
    expect(value.toCDN()).toBe("HASH'foo'");
  });

  test.each([
    'hash<<>>',
    'hash<<\'foo\', -16, "extra">>',
    'hash<<42>>',
    "hash<<'foo', 999>>",
    'hash<<\'foo\', "MD5">>',
  ])('%s throws SyntaxError', (source) => {
    expect(() => cbor.fromCDN(source)).toThrow(SyntaxError);
  });
});
