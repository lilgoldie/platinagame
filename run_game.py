import os
import sys
import subprocess
import time
import threading
import http.server
import socketserver
import random
import string
import signal

# --- CONFIG ---
PORT = 8000
ID_FILE = "platina_id.txt"
KEY_FILE = "platina_key"

def get_or_create_id():
    """Generates a persistent random ID for the game url."""
    if os.path.exists(ID_FILE):
        with open(ID_FILE, 'r') as f:
            game_id = f.read().strip()
            if game_id: return game_id
    
    # Generate new ID: platina-game-XXXX
    suffix = ''.join(random.choices(string.ascii_lowercase + string.digits, k=4))
    game_id = f"platina-game-{suffix}"
    
    with open(ID_FILE, 'w') as f:
        f.write(game_id)
    return game_id

class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    def handle_error(self, request, client_address):
        pass # Ignore pipe errors

def start_server():
    """Starts the game server in a separate thread."""
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    # Silent handler
    handler = http.server.SimpleHTTPRequestHandler
    handler.log_message = lambda a, b, c, d=None: None
    
    while True:
        try:
            httpd = ThreadedHTTPServer(("0.0.0.0", PORT), handler)
            print(f"[SERVER] Game running on Local Port {PORT} (Threaded)")
            httpd.serve_forever()
        except OSError:
            print(f"[SERVER] Port {PORT} busy. Retrying cleanup...")
            # Kill process on port 8000
            subprocess.run(["powershell", "-Command", f"Get-NetTCPConnection -LocalPort {PORT} -ErrorAction SilentlyContinue | ForEach-Object {{ Stop-Process -Id $_.OwningProcess -Force }} "], capture_output=True)
            time.sleep(1)
        except Exception as e:
            print(f"[SERVER] Error: {e}")
            time.sleep(2)

def start_tunnel(game_id):
    """Maintains the SSH tunnel using localhost.run (most stable free option)."""
    print(f"[TUNNEL] Starting Tunnel Service...")
    
    # Check key exists
    if not os.path.exists(KEY_FILE):
        print("[System] Generating secure identity (so link stays same)...")
        subprocess.run(["ssh-keygen", "-t", "ed25519", "-f", KEY_FILE, "-N", "", "-q"])
    
    # Command: ssh -i key -R 80:127.0.0.1:8000 nokey@localhost.run
    cmd = [
        "ssh",
        "-o", "StrictHostKeyChecking=no",
        "-o", "ServerAliveInterval=30",
        "-o", "ServerAliveCountMax=3",
        "-o", "ExitOnForwardFailure=yes",
        "-i", KEY_FILE,
        "-R", f"80:127.0.0.1:{PORT}",
        "nokey@localhost.run"
    ]
    
    while True:
        print("\n[TUNNEL] Connecting... (Please wait)")
        
        # We need to capture stdout/stderr to find the URL
        process = subprocess.Popen(
            cmd, 
            stdout=subprocess.PIPE, 
            stderr=subprocess.STDOUT, 
            universal_newlines=True,
            bufsize=1,            # Line buffered
            encoding='utf-8',     # Force text mode
            errors='replace'      # Avoid crash on weird chars
        )
        
        url_found = False
        
        # Read output line by line
        while True:
            output = process.stdout.readline()
            if output == '' and process.poll() is not None:
                break
            
            if output:
                # Print output for debug but clean it up
                # print(f"[Raw] {output.strip()}") 
                
                if "lhr.life" in output or "localhost.run" in output:
                    # Try to extract URL
                    import re
                    # Regex to find https://...lhr.life
                    match = re.search(r'(https://[a-zA-Z0-9-]+\.lhr\.life)', output)
                    if match:
                        final_url = match.group(1)
                        print(f"\n==========================================")
                        print(f"   GAME IS ONLINE!")
                        print(f"   LINK:  {final_url}")
                        print(f"==========================================\n")
                        print(f"(Keep this window open. Link stays persistent via 'platina_key')")
                        url_found = True
                    
        print("[TUNNEL] Connection dropped. Reconnecting in 3 seconds...")
        time.sleep(3)

def cleanup():
    # Kill any lingering specific processes related to this script
    # This is handled by the OS usually when main process dies, but we can be explicit
    pass

if __name__ == "__main__":
    # 1. Setup ID
    game_id = get_or_create_id()
    print(f"==========================================")
    print(f"   PLATINA GAME MANAGER v2.0")
    print(f"   PERMANENT ID: {game_id}")
    print(f"==========================================\n")

    # 2. Start Server Thread
    server_thread = threading.Thread(target=start_server, daemon=True)
    server_thread.start()
    
    # 3. Start Tunnel Loop (Main Thread)
    try:
        start_tunnel(game_id)
    except KeyboardInterrupt:
        print("\n[STOP] Shutting down...")
        sys.exit(0)
