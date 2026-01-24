import subprocess
import re
import time
import os

def main():
    print("Starting Cloudflare Tunnel...")
    # Clean old file
    if os.path.exists("tunnel_url.txt"):
        os.remove("tunnel_url.txt")

    process = subprocess.Popen(
        ["cloudflared", "tunnel", "--url", "http://localhost:8080"],
        stderr=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
        encoding='utf-8',
        errors='replace' # Handle encoding errors
    )

    url = None
    print("Waiting for URL...")
    
    # Read stderr line by line (cloudflared outputs to stderr)
    while True:
        line = process.stderr.readline()
        if not line:
            break
        print("Tunnel Log:", line.strip())
        
        match = re.search(r'https://[a-zA-Z0-9-]+\.trycloudflare\.com', line)
        if match:
            url = match.group(0)
            print(f"\nFOUND URL: {url}\n")
            with open("tunnel_url.txt", "w") as f:
                f.write(url)
            break
            
    # Keep running
    process.wait()

if __name__ == "__main__":
    main()
