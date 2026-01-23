import http.server
import socketserver
import os
import sys

PORT = 8000

class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    
    # Handle broken pipes without crashing or spamming
    def handle_error(self, request, client_address):
        pass

def run():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    # Silence default logging to reduce clutter
    handler = http.server.SimpleHTTPRequestHandler
    handler.log_message = lambda a, b, c, d=None: None
    
    while True:
        try:
            server = ThreadedHTTPServer(("0.0.0.0", PORT), handler)
            print(f"[{PORT}] Server Online. Waiting for players...")
            server.serve_forever()
        except OSError as e:
            if e.errno == 10048: # Address already in use
                print(f"[!] Port {PORT} busy. Retrying in 2 seconds...")
                import time
                time.sleep(2)
            else:
                print(f"[!] Error: {e}")
        except Exception as e:
            print(f"[!] Server crashed: {e}. Restarting...")
        except KeyboardInterrupt:
            print("\nShutting down...")
            break

if __name__ == '__main__':
    run()
