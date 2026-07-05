# @cbortech/hash-extension

[`@cbortech/cbor`](https://www.npmjs.com/package/@cbortech/cbor) 向けの暗号学的ハッシュ application-string 拡張です。

[`@cbortech/cbor`](https://www.npmjs.com/package/@cbortech/cbor) は、[CBOR](https://www.rfc-editor.org/rfc/rfc8949.html)、[CDN](https://datatracker.ietf.org/doc/draft-ietf-cbor-edn-literals/)、JavaScript 値の相互変換を行う TypeScript ライブラリです。

`@cbortech/cbor` のプレイグラウンドは https://cbor.tech/cbor/ で公開されています。

この拡張は、[CDN](https://datatracker.ietf.org/doc/draft-ietf-cbor-edn-literals/) の `hash` application-extension identifier を実装します。暗号学的ハッシュを計算し、その出力を CBOR バイト文字列として返します。

## インストール

```bash
npm install @cbortech/cbor @cbortech/hash-extension
```

## 使い方

```ts
import { CBOR } from '@cbortech/cbor';
import { hash } from '@cbortech/hash-extension';

const cbor = new CBOR({ extensions: [hash] });

// ハッシュ値を含む CDN をパースします。
const document = cbor.parse(`{
  "hash": hash'foo'
}`);
// document.hash は bare Uint8Array です。

// ハッシュ値を含む CDN を CBOR に変換します。
const encoded = cbor.compile("hash'foo'");
// encoded は Uint8Array として格納された CBOR バイナリデータです。
// エンコードされた CBOR 値を toHex() で確認します。
console.log(cbor.toHex(encoded));
// 58 20  -- Bytes of length 32
//    2C 26 B4 6B 68 FF C6 8F F9 9B 45 3C 1D 30 41 34 13 42 2D 70 64 83 BF A0 F9 8A 5E 88 62 66 E7 AE

// ハッシュ値を含む CDN を h'...' としてフォーマットします。
console.log(cbor.format(`{ "hash" : hash'foo' }`, { appStrings: false }));
// {"hash":h'2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae'}
```

## CDN 形式

- `hash'foo'` は UTF-8 テキスト `foo` に対して SHA-256 を計算します。
- `hash<<'foo'>>` はバイト文字列 `foo` に対して SHA-256 を計算します。
- `hash<<"foo">>` は UTF-8 テキスト `foo` に対して SHA-256 を計算します。
- `hash<<h'0102', -16>>` は生のバイト列に対して SHA-256 を計算します。
- `hash<<'foo', -44>>` は COSE 整数 ID でアルゴリズムを選択します。
- `hash<<'foo', "SHA-512">>` は COSE アルゴリズム名でアルゴリズムを選択します。

大文字の `HASH` バリアントは定義されていません。

## 対応アルゴリズム

- `-14` / `SHA-1`
- `-15` / `SHA-256/64`
- `-16` / `SHA-256`
- `-17` / `SHA-512/256`
- `-18` / `SHAKE128`
- `-43` / `SHA-384`
- `-44` / `SHA-512`
- `-45` / `SHAKE256`

## ライセンス

Apache-2.0
