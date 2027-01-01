from PIL import Image, ImageDraw
root = r'C:/Users/ASUS/Desktop/Health Check/frontend/public/characters/xiaoxi/actions'
out = r'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-turn-audit-20270101'
files = {'sport':'turn_sport_v2_inbetween_4f.png','training':'turn_training_v2_inbetween_4f.png','review':'turn_review_inbetween_4f.png','rest':'turn_rest_inbetween_4f.png'}
cw,ch = 336,756
scale=0.42
w=int(cw*scale); h=int(ch*scale)
for pack,fn in files.items():
    im = Image.open(f'{root}/{fn}').convert('RGBA')
    print(pack, im.size)
    cols = im.width // cw; rows = im.height // ch
    canvas = Image.new('RGBA',(cols*w, rows*h+30),(245,246,246,255))
    d=ImageDraw.Draw(canvas)
    for i in range(cols*rows):
        sx=(i%cols)*cw; sy=(i//cols)*ch
        crop=im.crop((sx,sy,sx+cw,sy+ch)).resize((w,h), Image.Resampling.LANCZOS)
        canvas.alpha_composite(crop,(i*w,30))
        d.text((i*w+8,8),f'{pack} stage4 frame {i}',fill=(10,40,40,255))
    canvas.save(f'{out}/stage4-turn-{pack}.png')
