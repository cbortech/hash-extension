import { type CborExtension, type ToCDNOptions } from '@cbortech/cbor';
import {
  CborByteString,
  CborNint,
  CborTextString,
  CborUint,
  type CborItem,
} from '@cbortech/cbor/ast';
import {
  adjustAppSeqIndicator,
  canonicalEncodingWidth,
  decideTaggedAppSeqRendering,
  resolveEiSuffix,
  type AppSeqRenderDecision,
} from '@cbortech/cbor/cdn';
import { sha1 } from '@noble/hashes/legacy.js';
import { sha256, sha384, sha512, sha512_256 } from '@noble/hashes/sha2.js';
import { shake128_32, shake256_64 } from '@noble/hashes/sha3.js';

// ─── Algorithms ───────────────────────────────────────────────────────────────

/** A hash function of the COSE Algorithms registry. */
interface HashAlgorithm {
  id: number;
  name: string;
  digest: (data: Uint8Array) => Uint8Array;
}

const ALGORITHMS: readonly HashAlgorithm[] = [
  { id: -14, name: 'SHA-1', digest: sha1 },
  {
    id: -15,
    name: 'SHA-256/64',
    digest: (data) => sha256(data).slice(0, 8),
  },
  { id: -16, name: 'SHA-256', digest: sha256 },
  { id: -17, name: 'SHA-512/256', digest: sha512_256 },
  { id: -18, name: 'SHAKE128', digest: shake128_32 },
  { id: -43, name: 'SHA-384', digest: sha384 },
  { id: -44, name: 'SHA-512', digest: sha512 },
  { id: -45, name: 'SHAKE256', digest: shake256_64 },
];

const ALGORITHM_BY_ID = new Map(ALGORITHMS.map((a) => [a.id, a]));
const ALGORITHM_BY_NAME = new Map(ALGORITHMS.map((a) => [a.name, a]));

const PREFIX_HASH = 'hash';
const DEFAULT_ALGORITHM_ID = -16;

type HashInput = CborTextString | CborByteString;

const textEncoder = new TextEncoder();

function digestOf(input: HashInput, algorithm: HashAlgorithm): Uint8Array {
  return algorithm.digest(
    input instanceof CborTextString
      ? textEncoder.encode(input.value)
      : input.value
  );
}

// ─── Literals ─────────────────────────────────────────────────────────────────

// `ignoreBOM: true` *keeps* a U+FEFF at the start, which is part of the input.
const utf8Strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

const NON_PRINTABLE = /[\x00-\x1f\x7f]/;
const TO_ESCAPE = /['\\\x00-\x1f\x7f\u200b-\u200d\u2028\u2029\ufeff]/g;
const SHORT_ESCAPES: Record<string, string> = {
  "'": "\\'",
  '\\': '\\\\',
  '\n': '\\n',
  '\r': '\\r',
  '\t': '\\t',
};

/** `'…'`, as a byte string or as what follows the prefix of an app-string. */
function singleQuoted(text: string): string {
  const escaped = text.replace(
    TO_ESCAPE,
    (char) =>
      SHORT_ESCAPES[char] ??
      `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
  return `'${escaped}'`;
}

/** The text to write `bytes` as, or `undefined` if they need `h'…'` etc. */
function textOfBytes(
  bytes: Uint8Array,
  sqstr: ToCDNOptions['sqstr'] = 'printable-string'
): string | undefined {
  if (sqstr === 'none') return undefined;
  let text: string;
  try {
    text = utf8Strict.decode(bytes);
  } catch {
    return undefined;
  }
  return sqstr === 'string' || !NON_PRINTABLE.test(text) ? text : undefined;
}

function bytesLiteral(
  bytes: Uint8Array,
  options: ToCDNOptions | undefined
): string {
  const text = textOfBytes(bytes, options?.sqstr);
  return text !== undefined
    ? singleQuoted(text)
    : new CborByteString(bytes).toCDN({
        bstrEncoding: options?.bstrEncoding,
        sqstr: 'none',
      });
}

/** `hash'…'` or `hash<<…>>` in the shortest form for this input. */
function hashLiteral(
  input: HashInput,
  algorithm: HashAlgorithm,
  options: ToCDNOptions | undefined
): string {
  const isDefault = algorithm.id === DEFAULT_ALGORITHM_ID;
  const isText = input instanceof CborTextString;
  const data = isText
    ? singleQuoted(input.value)
    : bytesLiteral(input.value, options);
  if (!isDefault) return `${PREFIX_HASH}<<${data}, "${algorithm.name}">>`;
  return isText ? `${PREFIX_HASH}${data}` : `${PREFIX_HASH}<<${data}>>`;
}

// ─── CborItem subclass ────────────────────────────────────────────────────────

/**
 * `decideTaggedAppSeqRendering()` with the node as the last argument. Versions
 * of `@cbortech/cbor` up to 0.27.3 don't declare it, and ignore it. Later ones
 * need it to keep the comments in `hash<<…>>`.
 */
const decideRendering: (
  ...args: [...Parameters<typeof decideTaggedAppSeqRendering>, node?: CborItem]
) => AppSeqRenderDecision = decideTaggedAppSeqRendering;

/** Byte string of a hash value whose toCDN() emits hash'…' notation. */
export class CborHashExt extends CborByteString {
  private readonly input: HashInput;
  private readonly algorithmId: number;

  constructor(output: Uint8Array, input: HashInput, algorithmId: number) {
    super(output);
    this.input = input;
    this.algorithmId = algorithmId;
  }

  override _toCDN(options: ToCDNOptions | undefined, depth: number): string {
    const algorithm = ALGORITHM_BY_ID.get(this.algorithmId);
    if (
      options?.appPrefix === false ||
      algorithm === undefined ||
      !this._isDigestOfInput(algorithm)
    )
      return super._toCDN(options, depth);

    const decision = decideRendering(
      options,
      this.appSeqSource,
      undefined,
      this.appSeqSourceFeatures,
      undefined,
      this
    );
    if (decision === 'structural') return super._toCDN(options, depth);

    const indicator = resolveEiSuffix(options, this.encodingWidth, () =>
      canonicalEncodingWidth(BigInt(this.value.length))
    );
    return decision === 'adjusted'
      ? adjustAppSeqIndicator(
          this.appSeqSource!,
          indicator,
          options,
          this.appSeqInnerEnd,
          this.appSeqComments
        )
      : hashLiteral(this.input, algorithm, options) + indicator;
  }

  /**
   * Whether hash'…' still stands for `value`. The contents of that, and of the
   * input, can be changed after parsing.
   */
  private _isDigestOfInput(algorithm: HashAlgorithm): boolean {
    const digest = digestOf(this.input, algorithm);
    return (
      digest.length === this.value.length &&
      digest.every((byte, i) => byte === this.value[i])
    );
  }
}

// ─── Extension ────────────────────────────────────────────────────────────────

function resolveAlgorithm(item: CborItem): HashAlgorithm {
  if (item instanceof CborUint || item instanceof CborNint) {
    const algorithm = ALGORITHM_BY_ID.get(Number(item.value));
    if (algorithm === undefined)
      throw new SyntaxError(
        `hash: unsupported COSE algorithm ID ${item.value}`
      );
    return algorithm;
  }
  if (item instanceof CborTextString) {
    const algorithm = ALGORITHM_BY_NAME.get(item.value);
    if (algorithm === undefined)
      throw new SyntaxError(
        `hash: unknown algorithm name: ${JSON.stringify(item.value)}`
      );
    return algorithm;
  }
  throw new SyntaxError('hash: algorithm must be an integer or text string');
}

const DEFAULT_ALGORITHM = ALGORITHM_BY_ID.get(DEFAULT_ALGORITHM_ID)!;

function computeHash(input: HashInput, algorithm: HashAlgorithm): CborHashExt {
  return new CborHashExt(digestOf(input, algorithm), input, algorithm.id);
}

export const hash: CborExtension = {
  appStringPrefixes: [PREFIX_HASH],
  // The result is a dedicated subclass that regenerates its notation by
  // default; 'optional' keeps the source spelling only when
  // ToCDNOptions.preserveAppPrefix is set, without changing the class.
  preserveAppSeqSource: 'optional',

  parseAppString(_prefix: string, content: string): CborItem {
    return computeHash(new CborTextString(content), DEFAULT_ALGORITHM);
  },

  parseAppSequence(_prefix: string, items: CborItem[]): CborItem {
    if (items.length === 0 || items.length > 2)
      throw new SyntaxError(
        `hash<<...>>: expected 1 or 2 items, got ${items.length}`
      );

    const [input, algorithm] = items;
    if (!(input instanceof CborTextString || input instanceof CborByteString))
      throw new SyntaxError(
        'hash: first argument must be a text or byte string'
      );

    return computeHash(
      input,
      algorithm === undefined ? DEFAULT_ALGORITHM : resolveAlgorithm(algorithm)
    );
  },
};

export default hash;
