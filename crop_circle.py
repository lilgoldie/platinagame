from PIL import Image, ImageDraw, ImageOps
import os

# Paths
input_path = r"C:/Users/admin/.gemini/antigravity/brain/80b2ae66-5f4e-4ea4-a447-4c03a486155f/uploaded_image_0_1769262923998.png"
output_path = r"c:/Users/admin/Desktop/ULTRASPAM/platina_game/santa_boss.png"

def crop_to_circle(img_path, out_path):
    try:
        img = Image.open(img_path).convert("RGBA")
        
        # Calculate square size
        width, height = img.size
        min_dim = min(width, height)
        
        # Crop to square center
        left = (width - min_dim)/2
        top = (height - min_dim)/2
        right = (width + min_dim)/2
        bottom = (height + min_dim)/2
        
        img = img.crop((left, top, right, bottom))
        
        # Create circular mask
        mask = Image.new('L', img.size, 0)
        draw = ImageDraw.Draw(mask)
        draw.ellipse((0, 0) + img.size, fill=255)
        
        # Apply mask
        result = ImageOps.fit(img, mask.size, centering=(0.5, 0.5))
        result.putalpha(mask)
        
        # Save
        result.save(out_path)
        print(f"Saved to {out_path}")
        
    except Exception as e:
        print(f"Error: {e}")

if __name__ == "__main__":
    crop_to_circle(input_path, output_path)
