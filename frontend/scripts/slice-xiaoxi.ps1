param([string]$Source = "$env:USERPROFILE\Desktop\1")
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Collections.Generic;
public static class XiaoXiSlice {
  const int W=336,H=378;
  public static void Export(string path,string dir) {
    using(var output=new Bitmap(W*4,H*2))
    using(var sheet=new Bitmap(path)){
      if(sheet.Width!=4*W || sheet.Height!=2*H) throw new ArgumentException(path);
      for(int f=0;f<8;f++){
        var pixels=new Color[W*H];
        var outside=new bool[W*H];
        var q=new Queue<int>();
        Action<int> visit=i=>{
          var c=pixels[i];
          if(!outside[i] && Math.Min(c.R,Math.Min(c.G,c.B))>=235){
            outside[i]=true;
            q.Enqueue(i);
          }
        };
        for(int i=0;i<pixels.Length;i++){
          int x=i%W,y=i/W;
          // The archived sleep sheet crosses the nominal row seam by 15px.
          int sy=f/4*H+y+(dir.EndsWith("sleep.png") ? 20 : 0);
          pixels[i]=sy<sheet.Height ? sheet.GetPixel(f%4*W+x,sy) : Color.White;
          if(x==0||y==0||x==W-1||y==H-1) visit(i);
        }
        while(q.Count>0){
          int i=q.Dequeue();
          if(i%W>0) visit(i-1);
          if(i%W<W-1) visit(i+1);
          if(i>=W) visit(i-W);
          if(i<W*(H-1)) visit(i+W);
        }
        int bottom=-1;
        for(int y=H-1;y>=0;y--){
          int count=0;
          for(int x=0;x<W;x++) if(!outside[y*W+x]) count++;
          if(count>=5){bottom=y;break;}
        }
        if(bottom<0) throw new ArgumentException(path);
        {
          for(int i=0;i<pixels.Length;i++){
            if(outside[i]) continue;
            int x=i%W,y=i/W+369-bottom;
            if(y<0||y>=H) throw new Exception("Clipping "+path+f);
            var c=pixels[i];
            if(x==0||x==W-1||i<W||i>=W*(H-1)) throw new Exception("Check border "+path+f);
            if(outside[i-1]||outside[i+1]||outside[i-W]||outside[i+W]){
              int a=Math.Min(255, (255-Math.Min(c.R,Math.Min(c.G,c.B)))*3);
              Func<int,int> unmatte=v=>Math.Max(0,255-(255-v)*255/a);
              c=Color.FromArgb(a,unmatte(c.R),unmatte(c.G),unmatte(c.B));
            }
            output.SetPixel(f%4*W+x,f/4*H+y,c);
          }
        }
      }
      output.Save(dir,ImageFormat.Png);
    }
  }
}
"@
foreach($action in 'idle','walk','wave','analyze','cheer','sport_relax','sleep'){
  $name="xiaoxi_${action}_8frames.jpg"
  $file=Join-Path $Source $name
  if($action -eq 'sleep' -and !(Test-Path $file)){
    $file="$PSScriptRoot\..\..\docs\evidence\xiaoxi-assistant-materials-20261231\sleep-source\$name"
  }
  $dir=New-Item -ItemType Directory -Force "$PSScriptRoot\..\public\pet\actions"
  [XiaoXiSlice]::Export($file,(Join-Path $dir.FullName "$action.png"))
}

