import os
import sys
import subprocess
import time
import threading
import http.server
import socketserver
import json

PORT = 8000
LINK_FILE = "current_link.txt"

class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    def handle_error(self, request, client_address):
        pass

def kill_port(port):
    subprocess.run(f"powershell -Command \"Get-NetTCPConnection -LocalPort {port} -ErrorAction SilentlyContinue | ForEach-Object {{ Stop-Process -Id $_.OwningProcess -Force }}\"", shell=True, capture_output=True)

def start_server():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    handler = http.server.SimpleHTTPRequestHandler
    handler.log_message = lambda a, b, c, d=None: None
    
    while True:
        try:
            # Bind to 0.0.0.0 to listen on all interfaces (fixes some local connection issues)
            httpd = ThreadedHTTPServer(("0.0.0.0", PORT), handler)
            httpd.serve_forever()
        except:
            kill_port(PORT)
            time.sleep(1)

def run_tunnel():
    """Uses Cloudflare tunnel but saves link to file and Telegram bot"""
    
    # Check if cloudflared exists
    exe = "cloudflared.exe"
    if not os.path.exists(exe):
        print("[DOWNLOAD] Getting Cloudflare Tunnel...")
        url = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
        import urllib.request
        import shutil
        with urllib.request.urlopen(url) as response, open(exe, 'wb') as out:
            shutil.copyfileobj(response, out)
    
    cmd = [exe, "tunnel", "--url", f"http://127.0.0.1:{PORT}"]
    
    print("\n" + "="*60)
    print("   PLATINA GAME - AUTO LINK MANAGER")
    print("="*60)
    
    while True:
        process = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            universal_newlines=True,
            bufsize=1,
            encoding='utf-8',
            errors='replace'
        )
        
        import re
        link_regex = re.compile(r'https://[a-zA-Z0-9-]+\.trycloudflare\.com')
        
        for line in iter(process.stdout.readline, ''):
            match = link_regex.search(line)
            if match:
                url = match.group(0)
                
                # Save to file
                with open(LINK_FILE, 'w', encoding='utf-8') as f:
                    f.write(url)
                
                print(f"\n✓ GAME ONLINE!")
                print(f"✓ Link: {url}")
                print(f"✓ Link saved to: {LINK_FILE}")
                print(f"\n[!] IMPORTANT: Link changes on restart.")
                print(f"[!] But you can read it from '{LINK_FILE}' automatically.\n")
                
                # Optional: Send to Telegram bot (if you want)
                # send_to_telegram(url)
        
        print("[!] Tunnel died. Restarting in 3 seconds...")
        time.sleep(3)

if __name__ == "__main__":
    # Cleanup
    kill_port(PORT)
    subprocess.run("taskkill /f /im cloudflared.exe", shell=True, capture_output=True)
    time.sleep(1)
    
    # Start server
    t = threading.Thread(target=start_server, daemon=True)
    t.start()
    print(f"[OK] Server running on 127.0.0.1:{PORT}")
    
    # Start tunnel
    try:
        run_tunnel()
    except KeyboardInterrupt:
        print("\nExiting...")
