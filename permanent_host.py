import os
import sys
import subprocess
import time
import threading
import http.server
import socketserver
import signal

# --- CONFIG ---
PORT = 8000
KEY_FILE = "platina_key"

# Define the server
class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    def handle_error(self, request, client_address):
        pass # Suppress broken pipe errors

def kill_process_on_port(port):
    """Kills any process listening on the specified port."""
    try:
        # Find PID
        cmd = f"netstat -aon | findstr :{port}"
        process = subprocess.Popen(cmd, shell=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        out, _ = process.communicate()
        
        if out:
            for line in out.decode().splitlines():
                parts = line.split()
                if "LISTENING" in parts:
                    pid = parts[-1]
                    # Kill it
                    subprocess.run(f"taskkill /F /PID {pid}", shell=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception:
        pass

def kill_ssh_processes():
    """Kills all ssh processes to ensure no conflicting tunnels."""
    subprocess.run("taskkill /F /IM ssh.exe", shell=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

def start_server():
    """Starts the python web server."""
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    handler = http.server.SimpleHTTPRequestHandler
    handler.log_message = lambda a, b, c, d=None: None # Silent
    
    try:
        httpd = ThreadedHTTPServer(("127.0.0.1", PORT), handler) # Bind to IPv4 localhost explicitly
        httpd.serve_forever()
    except Exception as e:
        print(f"[SERVER] Error: {e}")

def run_tunnel():
    """Runs the persistent SSH tunnel."""
    # Ensure key exists
    if not os.path.exists(KEY_FILE):
        print("[-] Key not found. Generating new permanent identity...")
        subprocess.run(f'ssh-keygen -t ed25519 -f {KEY_FILE} -N "" -q', shell=True)
    
    # We use -o ExitOnForwardFailure=yes so it dies if it can't bind, allowing retry
    # We map port 80 remote to 127.0.0.1:8000 local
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
    
    print("[-] Initializing Permanent Tunnel...")
    
    while True:
        process = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            universal_newlines=True,
            bufsize=1,            # Line buffered
            encoding='utf-8',
            errors='replace'
        )
        
        parsed_url = None
        
        for line in iter(process.stdout.readline, ''):
            # Debug: print(line, end='') 
            if "tunneled with tls" in line.lower() or "lhr.life" in line:
                # Extract URL
                import re
                match = re.search(r'(https://[a-zA-Z0-9-]+\.lhr\.life)', line)
                if match:
                    parsed_url = match.group(1)
                    print(f"\n" + "="*50)
                    print(f"   STATUS: ONLINE")
                    print(f"   PERMANENT LINK: {parsed_url}")
                    print(f"   (Link is tied to 'platina_key'. Do not delete it.)")
                    print(f"="*50 + "\n")
        
        # If loop finishes, process died
        print("[!] Tunnel connection lost. Retrying in 2 seconds...")
        time.sleep(2)

if __name__ == "__main__":
    print("--- PLATINA GAME CONTROLLER ---")
    
    # 1. Brutal Cleanup
    print("[-] Cleaning up old processes...")
    kill_ssh_processes()
    kill_process_on_port(PORT)
    time.sleep(1)
    
    # 2. Start Server Thread
    t = threading.Thread(target=start_server, daemon=True)
    t.start()
    print(f"[-] Game Server started on 127.0.0.1:{PORT}")
    
    # 3. Start Tunnel Loop
    try:
        run_tunnel()
    except KeyboardInterrupt:
        print("\nExiting...")
        kill_ssh_processes()
        kill_process_on_port(PORT)
