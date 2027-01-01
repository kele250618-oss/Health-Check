from PIL import Image
import json, os, numpy as np
root = r'C:/Users/ASUS/Desktop/Health Check/frontend/public/assets/outfits'
out = r'C:/Users/ASUS/Desktop/Health Check/docs/evidence/xiaoxi-turn-audit-20270101'
for pack in ['sport','training','review','rest']:
    m = json.load(open(f'{root}/{pack}/manifest.json', encoding='utf-8'))
    im = Image.open(f'{root}/{pack}/spritesheet_all.png').convert('RGBA')
    print(pack, im.size, 'baseline', m['baselineY'])
    frames = m['frames']
    arr = np.array(im)
    for name in ['idle_1','walk_r_1','walk_r_2','walk_r_3','walk_r_4','turn_r2l_1','turn_r2l_2','turn_r2l_3','turn_r2l_4','turn_r2l_5','walk_l_1','walk_l_2','walk_l_3','walk_l_4','turn_l2r_1','turn_l2r_2','turn_l2r_3','turn_l2r_4','turn_l2r_5']:
        f = frames[name]
        cell = arr[f['row']*200:(f['row']+1)*200, f['col']*200:(f['col']+1)*200, :]
        a = cell[:,:,3] > 24
        ys, xs = np.where(a)
        if len(xs)==0:
            print(name,'EMPTY'); continue
        print(f"  {name:12s} cell({f['col']},{f['row']}) bbox x[{xs.min()},{xs.max()}] y[{ys.min()},{ys.max()}] w={xs.max()-xs.min()+1} h={ys.max()-ys.min()+1} cx={(xs.min()+xs.max())/2:.1f} top={ys.min()} bottom={ys.max()}")
