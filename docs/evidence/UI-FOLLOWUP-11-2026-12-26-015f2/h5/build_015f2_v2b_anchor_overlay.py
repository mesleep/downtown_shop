#!/usr/bin/env python3
"""四方向最终接触锚点叠加（在成品 detailed sheet 上）：实心=实测在靴像素；空心=遮挡/边缘估计。"""
import os
from PIL import Image,ImageDraw,ImageFont
HERE=os.path.dirname(os.path.abspath(__file__)); EVID=os.path.dirname(HERE); ATT=os.path.join(EVID,'attachments'); SHEET=os.path.abspath(os.path.join(HERE,'../../../../assets/resources/art/characters/player/sheet.png'))
FB='/System/Library/Fonts/Hiragino Sans GB.ttc'; FT='/System/Library/Fonts/STHeiti Medium.ttc'
def f(p,s): return ImageFont.truetype(p,s)
# 与 PlayerFootContact.ts 一致（left/right, x,y, estimated）
T={
'down':(0,'正面↓ v2',{1:[('L',28.5,68.5,0),('R',19.5,54.5,1)],2:[('L',28,64.5,0)],3:[('L',28,61.5,0)],4:[('L',28.5,58,1)],5:[('L',28.5,54.5,1),('R',19,68.5,0)],6:[('R',19.5,64.5,0)],7:[('R',19.5,61.5,0)],8:[('R',19.5,57.5,0)]}),
'up':(4,'背面↑ v2B',{1:[('L',19.5,54.5,1),('R',28.5,68.5,0)],2:[('L',19.5,58.5,0)],3:[('L',19.5,62,0)],4:[('L',19.5,65.5,0)],5:[('L',19.5,68.5,0),('R',28.5,54.5,1)],6:[('R',28.5,58.5,0)],7:[('R',28.5,62.5,0)],8:[('R',28.5,65.5,0)]}),
'down_right':(7,'右下↘ v2B',{1:[('L',31.5,63.5,0),('R',16.6,58.6,0)],2:[('L',29.03,61.03,0)],3:[('L',26.55,58.55,0)],4:[('L',24.08,56.08,0)],5:[('L',21.6,53.6,1),('R',26.5,68.5,0)],6:[('R',24.03,66.03,0)],7:[('R',21.55,63.55,0)],8:[('R',18.25,61.25,1)]}),
}
im=Image.open(SHEET).convert('RGBA'); Z=6; CW,CH=48*Z,72*Z; W=len(T)*(CW+12)+12; H=9*CH+62
out=Image.new('RGBA',(W,H),(20,26,34,255)); d=ImageDraw.Draw(out)
for ci,(k,(col,lab,rows)) in enumerate(T.items()):
 x=12+ci*(CW+12); d.text((x+4,12),lab+' · 接触锚点',font=f(FT,20),fill=(255,220,120))
 for r in range(9):
  cell=im.crop((col*48,r*72,(col+1)*48,(r+1)*72)).resize((CW,CH),Image.Resampling.NEAREST); out.alpha_composite(cell,(x,50+r*CH)); d.text((x+2,50+r*CH+2),f'r{r}',font=f(FB,13),fill=(150,170,190))
  for side,px,py,est in rows.get(r,[]):
   cx=x+px*Z; cy=50+py*Z; colr=(96,235,150) if side=='L' else (255,155,112)
   if not est: d.ellipse((cx-7,cy-7,cx+7,cy+7),fill=colr,outline=(15,23,32),width=2)
   else: d.ellipse((cx-9,cy-9,cx+9,cy+9),outline=colr,width=3)
   d.text((cx+11,cy-9),side+('~' if est else ''),font=f(FT,14),fill=colr)
out.convert('RGB').save(os.path.join(ATT,'015f2-v2b-anchor-overlay.jpg'),quality=93)
print('anchor overlay ok')
