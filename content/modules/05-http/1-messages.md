---
id: http-messages
title: Requests and responses
minutes: 40
objective: Read and build HTTP messages, and say which side is responsible when something fails.
terms: [HTTP, Client, Server, Header, Status code, TLS]
predict:
  prompt: |
    A client sends `GET /tools/abc`. Tool ids are numbers, so "abc" can never be valid. Which group of status codes should the answer come from?
  options:
    - 2xx, because the server is working
    - 4xx, because the client must change the request
    - 5xx, because the server could not find it
  answer: 1
  why: |
    4xx means "your request has a problem, and sending it again unchanged will not help". 5xx means "our side has a problem". The difference decides who gets woken up at night.
exercise:
  title: Take a request apart
  brief: |
    An HTTP/1.1 request is text. Write `parse_request(raw)` that returns a dictionary with `method`, `path`, `headers` and `body`.

    - lines end with `\r\n`
    - header names ignore letter case, so store them in lower case
    - spaces around header values are removed
    - the body is everything after the first empty line
  starter: |
    RAW = (
        "POST /loans HTTP/1.1\r\n"
        "Host: tools.example.com\r\n"
        "Content-Type: application/json\r\n"
        "\r\n"
        '{"tool_id": 7}'
    )

    def parse_request(raw):
        lines = raw.split("\r\n")
        method, path, version = lines[0].split(" ")
        return {"method": method, "path": path, "headers": {}, "body": lines[-1]}

    print(parse_request(RAW))
  checks: |
    def check_first_line(ns):
        """Method and path come from the first line"""
        r = ns["parse_request"]("GET /tools HTTP/1.1\r\nHost: x\r\n\r\n")
        assert (r["method"], r["path"]) == ("GET", "/tools"), f"got {r}"

    def check_headers(ns):
        """Header names are lower case and values are stripped"""
        r = ns["parse_request"]("GET / HTTP/1.1\r\nHost: x\r\nACCEPT:   application/json  \r\n\r\n")
        assert r["headers"] == {"host": "x", "accept": "application/json"}, f"got {r['headers']}"

    def check_colon(ns):
        """A value may contain a colon"""
        r = ns["parse_request"]("GET / HTTP/1.1\r\nHost: localhost:8000\r\n\r\n")
        assert r["headers"].get("host") == "localhost:8000", f"got {r['headers']}"

    def check_body(ns):
        """The body is kept complete, even when it contains empty lines"""
        r = ns["parse_request"]("POST / HTTP/1.1\r\nHost: x\r\n\r\none\r\n\r\ntwo")
        assert r["body"] == "one\r\n\r\ntwo", f"got {r['body']!r}"

    def check_no_body(ns):
        """A request without a body has an empty string"""
        assert ns["parse_request"]("GET / HTTP/1.1\r\nHost: x\r\n\r\n")["body"] == ""
  hints:
    - Find the border first. What exact characters stand between the headers and the body?
    - "`text.partition(sep)` splits only at the *first* separator and always returns three parts. It helps twice here."
    - "`head, _, body = raw.partition(\"\\r\\n\\r\\n\")`. Then split `head` into lines. For every line after the first: `name, _, value = line.partition(\":\")`."
  solution: |
    RAW = (
        "POST /loans HTTP/1.1\r\n"
        "Host: tools.example.com\r\n"
        "Content-Type: application/json\r\n"
        "\r\n"
        '{"tool_id": 7}'
    )

    def parse_request(raw):
        head, _, body = raw.partition("\r\n\r\n")
        first, *header_lines = head.split("\r\n")
        method, path, _version = first.split(" ")
        headers = {}
        for line in header_lines:
            name, _, value = line.partition(":")
            headers[name.strip().lower()] = value.strip()
        return {"method": method, "path": path, "headers": headers, "body": body}

    print(parse_request(RAW))
  solution_note: |
    There is no magic inside a request. Still, never use a home-made parser on the internet. Real ones handle repeated headers, size limits, and messages built to confuse two servers about where a request ends.
local: |
  Look at real traffic. Run this and find the request line, the headers and the status line. Lines with `>` were sent, lines with `<` were received.

  ```bash
  curl -v https://example.com/ -o /dev/null
  ```

  Then open your browser's developer tools, choose the **Network** tab, load any page and click one request. You will find the same parts.
ai:
  goal: Explain an unknown header, then check the explanation.
  prompt: |
    In a response I see this header:
    Cache-Control: private, max-age=60

    Explain each part for a beginner, in at most four sentences.
    Then name one situation where this header would cause a visible bug.
    Tell me which official document defines it, so I can check your answer.
  good: |
    It says that only the user's own browser may store the answer, and for 60 seconds. A fitting bug: you change your name and still see the old one for a minute. It should point to the HTTP caching standard, RFC 9111, or to MDN. Open the document. References are often slightly wrong.
  verify:
    - I opened the reference, and it exists.
    - The definition there matches the explanation.
    - I could observe the behaviour in my browser.
challenge:
  kind: debug
  title: 200 OK, and nothing works
  intro: A dashboard counts errors by status code. It shows zero errors all day, while users complain that loans fail.
  code: |
    HTTP/1.1 200 OK
    Content-Type: application/json

    {"success": false, "error": "database connection refused"}
  lang: http
  question: |
    What is wrong with this response? Who is misled by it? What should it look like?
  answer: |
    The status says "fine" and the body says "failed". Monitoring, proxies, caches and client libraries look at the status, so all of them are misled. Some could even cache this answer.

    It should be `503 Service Unavailable`, with a message for the user such as "Please try again in a few minutes". The detail "database connection refused" belongs in your logs. It helps an attacker more than it helps a user.
checkpoint:
  questions:
    - prompt: "Which code fits: the request is valid, but the tool is already on loan?"
      options: ["400 Bad Request", "409 Conflict", "500 Internal Server Error"]
      answer: 1
      why: The request is well formed, but it conflicts with the current state. The same request may succeed tomorrow.
    - prompt: Who can read the content of a request sent with HTTPS?
      options:
        - Everyone on the same Wi-Fi network
        - Only the two ends of the encrypted connection
        - Nobody, not even the server
      answer: 1
      why: TLS protects data *on the way*. Where it ends, often at a proxy, the data is readable again. It says nothing about how the server stores it.
    - prompt: HTTP is called "stateless". What does that mean for your API?
      options:
        - The server cannot store any data
        - Each request must carry what the server needs to understand it, for example a session cookie
        - Every request needs a new password
      answer: 1
      why: The protocol does not connect one request to the next. Cookies and tokens do that job.
  explain:
    prompt: |
      Describe what happens from pressing "Borrow" in the browser until the answer appears. Name the parts of the request and the response, and say what could fail at two different points.
    rubric:
      - I named the method, path, headers and body
      - I named the status code and what it tells the client
      - I described two failures at different points, and whose side each one is on
    model: |
      The browser finds the server's address, opens an encrypted connection and sends `POST /loans` with headers such as `Content-Type: application/json`, and a JSON body with the tool id. The server checks it, saves the loan and answers `201` with the new loan. If the tool id is missing, the answer is 422 and the client must fix the request. If the database is down, the answer is 503, and that is our problem. The connection can also break before the answer arrives, and then the client does not know if the loan exists.
recap:
  - A request has a method, a path, headers and sometimes a body. A response has a status, headers and a body.
  - 4xx means the client should change something. 5xx means the server side failed.
  - The status code must tell the truth, because machines read only that.
refs:
  - {title: "MDN: an overview of HTTP", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview"}
  - {title: "MDN: HTTP response status codes", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status"}
  - {title: "RFC 9110: HTTP semantics", url: "https://www.rfc-editor.org/rfc/rfc9110"}
---
**HTTP** is a conversation with fixed rules. A **client** (a browser, a phone app, another service) sends a request. A **server** sends back a response. The client always speaks first.

```http
POST /loans HTTP/1.1
Host: tools.example.com
Content-Type: application/json

{"tool_id": 7}
```

The first line has the **method** (what to do), the **path** (to which thing) and the protocol version. The **headers** follow, one per line. They describe the message. After an empty line comes the **body**.

```http
HTTP/1.1 201 Created
Content-Type: application/json
Location: /loans/31

{"id": 31, "tool_id": 7, "due": "2026-03-10"}
```

Follow one request through a whole system. Try the different endings.

[[sim:request-flow]]

## Status codes

| Code | Meaning | Use it when |
| --- | --- | --- |
| 200 | OK | The answer is in the body |
| 201 | Created | Something new exists now |
| 204 | No content | It worked, nothing to show |
| 400 / 422 | Bad request / unprocessable | The data is malformed or breaks a rule. FastAPI uses 422 for validation |
| 401 | Unauthorized | We do not know who you are |
| 403 | Forbidden | We know who you are, and you may not |
| 404 | Not found | It does not exist, or we do not want to say |
| 409 | Conflict | Valid, but not possible in the current state |
| 429 | Too many requests | Slow down |
| 500 / 503 | Server error / unavailable | Our bug / temporarily not working |

## HTTPS

HTTPS is the same conversation inside an encrypted connection, made with **TLS**. Without it, anyone on the way can read and change the messages, including passwords. Every service you put on the internet should use it.
