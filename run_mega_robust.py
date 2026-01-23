import os
import sys
import time
import subprocess
import threading
import http.server
import socketserver
import urllib.request
import shutil

# --- CONFIG ---
PORT = 8000
CLOUDFLARED_URL = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
EXE_NAME = "cloudflared.exe"

class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    def handle_error(self, request, client_address):
        pass

def download_cloudflared():
    if os.path.exists(EXE_NAME):
        return
    
    print(f"[SYSTEM] Downloading Cloudflare Tunnel (Reliable Engine)...")
    try:
        with urllib.request.urlopen(CLOUDFLARED_URL) as response, open(EXE_NAME, 'wb') as out_file:
            shutil.copyfileobj(response, out_file)
        print("[SYSTEM] Download complete.")
    except Exception as e:
        print(f"[ERROR] Failed to download cloudflared: {e}")
        sys.exit(1)

def start_server():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    handler = http.server.SimpleHTTPRequestHandler
    handler.log_message = lambda a, b, c, d=None: None
    
    while True:
        try:
            httpd = ThreadedHTTPServer(("0.0.0.0", PORT), handler)
            httpd.serve_forever()
        except OSError:
            # Kill conflicting process
            subprocess.run(["powershell", "-Command", f"Get-NetTCPConnection -LocalPort {PORT} -ErrorAction SilentlyContinue | ForEach-Object {{ Stop-Process -Id $_.OwningProcess -Force }} "], capture_output=True)
            time.sleep(1)
        except Exception:
            time.sleep(1)

def start_tunnel():
    print(f"[SYSTEM] Starting Cloudflare Secure Tunnel...")
    
    # cmd: cloudflared tunnel --url http://127.0.0.1:8000
    cmd = [EXE_NAME, "tunnel", "--url", f"http://127.0.0.1:{PORT}"]
    
    process = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        universal_newlines=True,
        bufsize=1,
        encoding='utf-8',
        errors='replace'
    )
    
    print("\n=======================================================")
    print("   SEARCHING FOR SECURE LINK... (Please wait)")
    print("=======================================================\n")
    
    import re
    link_regex = re.compile(r'https://[a-zA-Z0-9-]+\.trycloudflare\.com')
    
    for line in iter(process.stdout.readline, ''):
        # print(f"[DEBUG] {line.strip()}")
        match = link_regex.search(line)
        if match:
            url = match.group(0)
            print(f"\n\nActions Required:")
            print(f"1. COPY this link:")
            print(f"   --->  {url}  <---")
            print(f"\n2. Send it to your friends.")
            print(f"3. DO NOT CLOSE THIS WINDOW (or link will die).")
            print(f"\n4. Enjoy Platina Game!\n")

if __name__ == "__main__":
    print("--- PLATINA GAME LAUNCHER v3.0 (Cloudflare Edition) ---")
    
    # 0. Cleanup old
    subprocess.run(["taskkill", "/f", "/im", EXE_NAME], capture_output=True)
    
    # 1. Prepare Engine
    download_cloudflared()
    
    # 2. Start Server
    server_thread = threading.Thread(target=start_server, daemon=True)
    server_thread.start()
    
    # 3. Start Tunnel
    try:
        start_tunnel()
    except KeyboardInterrupt:
        print("Exiting...")
        subprocess.run(["taskkill", "/f", "/im", EXE_NAME], capture_output=True)
