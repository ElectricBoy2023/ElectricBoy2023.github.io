# GPT-ZIP v1

GPT-ZIP is a compact, single-line format for describing files to bundle into one ZIP archive. It supports both inline text files and files fetched from direct URLs.

## Payload

Use one line, prefixed with `GPTZIP1:`:

```text
GPTZIP1:{"files":[{"name":"notes.txt","text":"Hello from GPT-ZIP!\\nThis text is embedded directly."},{"name":"assets/cat.png","url":"https://example.com/cat.png"}]}
```

Each file object must contain exactly one of:

- `text`: the complete contents of a text file. Newlines and special characters must be escaped as valid JSON.
- `url`: a direct HTTP(S) URL for a file to fetch.

URL-encode the complete payload and append it to:

`/gpt-zip/analysis.html?data=`

The browser creates the ZIP locally with JSZip. Inline text is written directly into the archive; URL files are fetched by the browser. No file is uploaded to this website.

## Constraints

- 1–100 files.
- 50 MiB total content/download size.
- Direct HTTP(S) URLs only; remote hosts must permit CORS.
- Names are relative ZIP paths. Absolute paths, dot segments, and backslashes are rejected.
- Do not use URLs containing credentials or links that require sign-in.

The processor also accepts the earlier JSON form `{"v":1,"f":[{"n":"file.txt","u":"https://example.com/file.txt"}]}` for compatibility.
