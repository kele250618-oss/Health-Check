from PIL import Image, ImageDraw
import json
root = r'C:/Users/ASUS/Desktop/Health Check/frontend/public/assets/outfits'
out = r'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-turn-audit-20270101'
for pack in ['sport','training','review','rest']:
    m = json.load(open(f'{root}/{pack}/manifest.json', encoding='utf-8'))
    sheet = Image.open(f'{root}/{pack}/spritesheet_all.png').convert('RGBA')
    seq = ['walk_r_2','walk_r_3','walk_r_4','turn_r2l_1','turn_r2l_2','turn_r2l_3','turn_r2l_4','turn_r2l_5','walk_l_1','walk_l_2']
    scale=2; cell=200; w=cell*scale; h=cell*scale; top=34
    canvas = Image.new('RGBA', (len(seq)*w, h+top), (245,246,246,255))
    d = ImageDraw.Draw(canvas)
    baseline=m['baselineY']
    for i,name in enumerate(seq):
        f=m['frames'][name]
        crop=sheet.crop((f['col']*200,f['row']*200,f['col']*200+200,f['row']*200+200)).resize((w,h), Image.Resampling.LANCZOS)
        canvas.alpha_composite(crop,(i*w,top))
        d.rectangle([i*w,top,i*w+w-1,top+h-1],outline=(200,205,205,255))
        d.line([i*w,top+baseline*scale,i*w+w-1,top+baseline*scale],fill=(220,80,80,120),width=1)
        d.line([i*w+100*scale,top,i*w+100*scale,top+h-1],fill=(80,140,220,100),width=1)
        d.text((i*w+8,8),f'{pack} {name}',fill=(10,40,40,255))
    canvas.save(f'{out}/turn-keyframes-{pack}.png')
print('done')
