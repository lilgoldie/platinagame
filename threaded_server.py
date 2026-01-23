import http.server
import socketserver
import os
import sys

# Reverting to port 8000 as requested
PORT = 8000

class ThreadingSimpleServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True

def run():
    try:
        os.chdir(os.path.dirname(os.path.abspath(__file__)))
        
        handler = http.server.SimpleHTTPRequestHandler
        # Allow faster reuse of the port
        ThreadingSimpleServer.allow_reuse_address = True
        
        server_address = ("", PORT)
        
        print(f"[-] Starting server on port {PORT}...")
        
        with ThreadingSimpleServer(server_address, handler) as httpd:
            print(f"[+] SUCCESS! Server running on port {PORT} (Threaded)")
            print(f"[+] Multiple players can now join.")
            httpd.serve_forever()
            
    except OSError as e:
        print(f"\n[!] ERROR: Port {PORT} is busy.")
        print(f"[!] Please check if you have another 'PLATINA SERVER' window open.")
        print(f"[!] Detail: {e}")
    except Exception as e:
        print(f"\n[!] ERROR: {e}")
    finally:
        print("\n[?] Server stopped.")
        input("Press Enter to exit...")

if __name__ == '__main__':
    run()
