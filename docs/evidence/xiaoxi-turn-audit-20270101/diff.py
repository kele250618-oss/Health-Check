from PIL import Image, ImageChops
import json, hashlib
root = r'C:/Users/ASUS/Desktop/Health Check/frontend/public/assets/outfits'
for pack in ['sport','training','review','rest']:
    m=json.load(open(f'{root}/{pack}/manifest.json',encoding='utf-8'))
    sh=Image.open(f'{root}/{pack}/spritesheet_all.png').convert('RGBA')
    def crop(name):
        f=m['frames'][name]
        return sh.crop((f['col']*200,f['row']*200,f['col']*200+200,f['row']*200+200))
    names=['walk_r_1','walk_r_2','walk_r_3','walk_r_4','turn_r2l_1','turn_r2l_2','turn_r2l_3','turn_r2l_4','turn_r2l_5','walk_l_1','walk_l_2','walk_l_3','walk_l_4','idle_1','idle_3']
    print('\n==',pack)
    hashes={}
    for n in names:
        h=hashlib.md5(crop(n).tobytes()).hexdigest()[:8]
        hashes.setdefault(h,[]).append(n)
    print({k:v for k,v in hashes.items() if len(v)>1})
    # for turn frames compare with walk frame nearest difference
    for t in ['turn_r2l_1','turn_r2l_2','turn_r2l_3','turn_r2l_4','turn_r2l_5']:
        ti=crop(t)
        best=[]
        for w in ['walk_r_1','walk_r_2','walk_r_3','walk_r_4','walk_l_1','walk_l_2','walk_l_3','walk_l_4','idle_1']:
            diff=ImageChops.difference(ti,crop(w))
            bbox=diff.getbbox()
            # mean abs alpha+color diff
            import numpy as np
            a=np.asarray(ti,dtype=np.int16); b=np.asarray(crop(w),dtype=np.int16)
            mad=float(np.abs(a-b).mean())
            best.append((round(mad,2),w,bbox is None))
        best.sort()
        print(t, 'closest:', best[:3])
