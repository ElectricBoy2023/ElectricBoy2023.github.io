# GPT-ZIP v1

GPT-ZIP is a compact, single-line format for describing files to bundle into one ZIP archive.

## Payload

Use one line:

```text
GPTZIP1:{"files":[{"name":"notes.txt","url":"https://example.com/notes.txt"},{"name":"assets/cat.png","url":"https://example.com/cat.png"}]}
```

URL-encode the complete payload and append it to:

`/gpt-zip/analysis.html?data=`

The browser fetches each URL and creates the ZIP locally with JSZip. No file is uploaded to this website.

## Constraints

- 1–100 files.
- 50 MiB total fetched data.
- Direct HTTP(S) URLs only; remote hosts must permit CORS.
- Names are relative ZIP paths. Absolute paths, dot segments, and backslashes are rejected.
- Do not use URLs containing credentials or links that require sign-in.

The processor also accepts the earlier JSON form `{"v":1,"f":[{"n":"file.txt","u":"https://example.com/file.txt"}]}` for compatibility.
