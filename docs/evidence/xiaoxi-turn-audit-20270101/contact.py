from PIL import Image, ImageDraw
import json
root = r'C:/Users/ASUS/Desktop/Health Check/frontend/public/assets/outfits'
out = r'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-turn-audit-20270101'
seqs = {
 'walk_r_to_l': ['walk_r_1','walk_r_2','walk_r_3','walk_r_4','turn_r2l_1','turn_r2l_2','turn_r2l_3','turn_r2l_4','turn_r2l_5','walk_l_1','walk_l_2','walk_l_3','walk_l_4'],
 'walk_l_to_r': ['walk_l_1','walk_l_2','walk_l_3','walk_l_4','turn_l2r_1','turn_l2r_2','turn_l2r_3','turn_l2r_4','turn_l2r_5','walk_r_1','walk_r_2','walk_r_3','walk_r_4'],
}
for pack in ['sport','training','review','rest']:
    m = json.load(open(f'{root}/{pack}/manifest.json', encoding='utf-8'))
    sheet = Image.open(f'{root}/{pack}/spritesheet_all.png').convert('RGBA')
    cells = 13; cell=200; top=34
    canvas = Image.new('RGBA', (cells*cell, 2*(cell+top)), (245,246,246,255))
    d = ImageDraw.Draw(canvas)
    baseline = m['baselineY']
    for r,(label, seq) in enumerate(seqs.items()):
        y0 = r*(cell+top)
        d.text((8,y0+8), f'{pack}  {label}', fill=(20,30,30,255))
        for i,name in enumerate(seq):
            f = m['frames'][name]
            crop = sheet.crop((f['col']*200, f['row']*200, f['col']*200+200, f['row']*200+200))
            x0 = i*cell
            canvas.alpha_composite(crop, (x0, y0+top))
            d.rectangle([x0,y0+top,x0+cell-1,y0+top+cell-1], outline=(210,215,215,255))
            d.line([x0,y0+top+baseline,x0+cell-1,y0+top+baseline], fill=(220,80,80,140), width=1)
            d.line([x0+100,y0+top,x0+100,y0+top+199], fill=(80,140,220,100), width=1)
            d.text((x0+4, y0+top+2), name, fill=(10,50,50,255))
    canvas.save(f'{out}/turn-sequence-{pack}.png')
    print('saved', pack)
