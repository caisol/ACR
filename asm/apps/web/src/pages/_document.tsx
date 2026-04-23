// apps/web/src/pages/_document.tsx
import { Html, Head, Main, NextScript } from "next/document";

export default function Document() {
  return (
    <Html lang="en">
      <Head />
      <body style={{ margin: 0, background: "#030712" }}>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
