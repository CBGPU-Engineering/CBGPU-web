#!/usr/bin/python3 -I
"""Alertmanager -> Discord, on loopback. Uses the messenger already set up on this computer, so no second key is stored.
An error answer makes Alertmanager try again."""
import http.server, json, os, subprocess, sys

HERMES = os.path.expanduser('~/.hermes/hermes-agent/.hermes/bin/hermes')
TARGET = os.environ.get('CBGPU_ALERT_TARGET', 'discord')
ICON = {'critical': '🔴', 'warning': '🟡'}


def text(body):
    lines = []
    for alert in body['alerts'][:15]:
        done = alert['status'] == 'resolved'; labels, notes = alert['labels'], alert['annotations']
        lines.append(f"{'✅ 해결' if done else ICON.get(labels.get('severity'), '⚪') + ' 발생'} **{notes.get('summary') or labels['alertname']}**")
        if not done and notes.get('description'): lines.append(notes['description'])
    if len(body['alerts']) > 15: lines.append(f"외 {len(body['alerts']) - 15}건")
    return '\n'.join(lines).replace('@', '＠')[:1900]


class Handler(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        code = 500
        try:
            size = int(self.headers.get('Content-Length', 0))
            if self.path != '/alert' or self.headers.get_content_type() != 'application/json' or size > 1 << 20: code = 400
            else:
                sent = subprocess.run([HERMES, 'send', '--to', TARGET, '--json', '--file', '-'], input=text(json.loads(self.rfile.read(size))), text=True, capture_output=True, timeout=40)
                code = 200 if sent.returncode == 0 else 502
                print('delivered ' + ' '.join(sent.stdout.split())[:200] if code == 200 else 'failed: ' + sent.stderr[-300:], flush=True)
        except (ValueError, KeyError, TypeError) as error: code = 400; print('bad alert', error, flush=True)
        except subprocess.TimeoutExpired: print('timed out', flush=True)
        self.send_response(code); self.send_header('Content-Length', '0'); self.end_headers()
    def log_message(self, *_): pass


if __name__ == '__main__':
    http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1]) if len(sys.argv) > 1 else 9095), Handler).serve_forever()
