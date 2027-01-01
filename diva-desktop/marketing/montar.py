import json, subprocess, os, sys
from PIL import Image, ImageDraw, ImageFont
R='/tmp/claude-0/s/462070227040/scratchpad/reels/'; B=R+'build/'
C='/tmp/claude-0/s/462070227040/scratchpad/cinema/'; P='/tmp/claude-0/s/462070227040/scratchpad/pers/'
W,H,FPS=1080,1920,30
SANS='/usr/share/fonts/opentype/inter/Inter-SemiBold.otf'; SERIF='/usr/share/fonts/truetype/freefont/FreeSerifItalic.ttf'; SANSR='/usr/share/fonts/opentype/inter/Inter-Medium.otf'
PAL=json.load(open(R+'palavras.json'))
def run(a): r=subprocess.run(a,capture_output=True,text=True); 
def sh(cmd):
    r=subprocess.run(cmd,shell=True,capture_output=True,text=True)
    if r.returncode: print(r.stderr[-1500:]); sys.exit(1)
def fonte(f,s): return ImageFont.truetype(f,s)
def clip(src):
    if src.startswith('tela:'): return ('img', R+'tela/'+src[5:]+'.png')
    if '/' in src: return ('vid', src)
    p = P+src+'-bruto.mp4' if src.split('-')[0] in ('homem','menino','menina','adolescente','idosa') else C+src.replace('mulher-','').replace('falando-neutro','falando')+'-bruto.mp4'
    return ('vid', p)
def tomada(i, src, dur, cx=0.32):
    t,p=clip(src); out=f'{B}s{i:02d}.mp4'; n=int(round(dur*FPS))
    if t=='img':
        # tela do app sobre papel, com aproximação lenta
        vf=f"scale=1080:-2,pad=1080:1920:0:(1920-ih)/2:color=0xF4EFE6,scale=2160:3840,zoompan=z='1+0.05*on/{n}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={n}:s=1080x1920:fps={FPS}"
        sh(f'ffmpeg -loglevel error -y -loop 1 -i "{p}" -vf "{vf},format=yuv420p" -frames:v {n} -r {FPS} -c:v libx264 -crf 18 -preset fast {out}')
    else:
        # vídeo de cinema recortado na vertical em torno do rosto, com leve aproximação; ida e volta se for mais longo que o clipe
        sw=int(1920*1920/1080)
        base=f"[0:v]trim=start=0.3:end=6.0,setpts=PTS-STARTPTS,split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1:a=0,loop=-1:size=400"
        x=max(0,min(sw-W,int(cx*sw-W/2)))
        vf=f"{base},scale={sw}:1920,crop={W}:{H}:{x}:0,scale='{W}*(1+0.06*t/{dur})':-2:eval=frame,crop={W}:{H},fps={FPS},trim=duration={dur},format=yuv420p[v]"
        sh(f'ffmpeg -loglevel error -y -i "{p}" -filter_complex "{vf}" -map "[v]" -an -c:v libx264 -crf 18 -preset fast {out}')
    return out
def legenda_png(txt, path, tam=58):
    im=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(im); f=fonte(SANS,tam)
    linhas=[]; cur=''
    for w in txt.split():
        t=(cur+' '+w).strip()
        if d.textlength(t,font=f)>W-260 and cur: linhas.append(cur); cur=w
        else: cur=t
    linhas.append(cur)
    lh=tam*1.25; y0=H*0.70-len(linhas)*lh/2
    for k,l in enumerate(linhas):
        tw=d.textlength(l,font=f); x=(W-tw)/2; y=y0+k*lh
        d.rounded_rectangle([x-22,y-10,x+tw+22,y+tam+14],radius=14,fill=(20,24,28,190))
        d.text((x,y),l,font=f,fill=(255,255,255,255))
    im.save(path)
def marca_png(path):
    im=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(im); f=fonte(SERIF,44)
    t='Divã Psicanalítico'; tw=d.textlength(t,font=f)
    d.rounded_rectangle([(W-tw)/2-24,70,(W+tw)/2+24,140],radius=30,fill=(20,24,28,150)); d.text(((W-tw)/2,78),t,font=f,fill=(255,255,255,235)); im.save(path)
def final_png(path, sub):
    im=Image.new('RGB',(W,H),(28,38,40)); d=ImageDraw.Draw(im)
    f1=fonte(SERIF,110); f2=fonte(SANSR,44); f3=fonte(SANS,52)
    for t,f,y,c in [('Divã',f1,700,(244,239,230)),('Psicanalítico',f1,830,(244,239,230)),(sub,f2,1020,(190,205,200)),('link na bio',f3,1180,(233,196,140))]:
        tw=d.textlength(t,font=f); d.text(((W-tw)/2,y),t,font=f,fill=c)
    d.line([(W/2-120,990),(W/2+120,990)],fill=(233,196,140),width=3); im.save(path)
def blocos(words, maxw=4):
    ws=[w for w in words if w['type']=='word' and not w['text'].startswith('[')]; out=[]; cur=[]
    for w in ws:
        cur.append(w)
        if len(cur)>=maxw or w['text'][-1] in '.,?:!':
            out.append((cur[0]['start'],cur[-1]['end'],' '.join(x['text'] for x in cur))); cur=[]
    if cur: out.append((cur[0]['start'],cur[-1]['end'],' '.join(x['text'] for x in cur)))
    # cada legenda fica até a próxima começar (no máximo +0.6 s)
    res=[]
    for k,(a,b,t) in enumerate(out):
        nb=out[k+1][0] if k+1<len(out) else b+0.6; res.append((a,min(nb,b+0.6),t))
    return res
def reel(nome, tomadas, narr, extra_audio=None, extra_rotulo=None, sub='Estudo e treino em psicanálise', legendas=True, fim=2.6, musica=None):
    for f in os.listdir(B): os.remove(B+f)
    arqs=[tomada(i,s,d,*(c if c else [])) for i,(s,d,*c) in enumerate(tomadas)]
    T=sum(d for _,d,*_ in tomadas)
    final_png(B+'fim.png',sub); sh(f'ffmpeg -loglevel error -y -loop 1 -i {B}fim.png -vf "fade=in:0:12,format=yuv420p" -frames:v {int(fim*FPS)} -r {FPS} -c:v libx264 -crf 18 {B}zz.mp4')
    open(B+'l.txt','w').write(''.join(f"file '{a}'\n" for a in arqs+[B+'zz.mp4']))
    sh(f'ffmpeg -loglevel error -y -f concat -safe 0 -i {B}l.txt -c copy {B}junto.mp4')
    # sobreposições: marca no alto durante as tomadas, legendas sincronizadas com a narração
    marca_png(B+'marca.png'); ov=[]; t0=0
    for s_,d_,*_ in tomadas:
        if not s_.startswith('tela:'): ov.append((B+'marca.png',t0,t0+d_))
        t0+=d_
    if legendas and narr:
        for k,(a,b,t) in enumerate(blocos(PAL[narr])): legenda_png(t,f'{B}leg{k:02d}.png'); ov.append((f'{B}leg{k:02d}.png',a,b))
    if extra_rotulo:
        a,b,t=extra_rotulo; legenda_png(t,B+'rot.png',52); ov.append((B+'rot.png',a,b))
    ins=' '.join(f'-i {p}' for p,_,_ in ov); fc='[0:v]'; 
    parts=[]; prev='[0:v]'
    for k,(p,a,b) in enumerate(ov):
        parts.append(f"{prev}[{k+1}:v]overlay=0:0:enable='between(t,{a:.2f},{b:.2f})'[o{k}]"); prev=f'[o{k}]'
    # áudio: narração (+ trecho gravado), normalizado para -16 LUFS
    aud=f'-i {R}narr-{narr}.mp3' if narr else ''
    na=len(ov)+1; ac=''
    if narr and extra_audio:
        src,ini,dur,em=extra_audio
        aud+=f' -ss {ini} -t {dur} -i {src}'
        ac=f";[{na}:a]aresample=44100,aformat=channel_layouts=stereo,apad=pad_dur=1[n];[{na+1}:a]aresample=44100,aformat=channel_layouts=stereo,adelay={int(em*1000)}|{int(em*1000)}[x];[n][x]amix=inputs=2:duration=longest:normalize=0,apad[voz]"
        nm=na+2
    elif narr:
        ac=f";[{na}:a]aresample=44100,aformat=channel_layouts=stereo,apad[voz]"; nm=na+1
    if narr and musica:
        TT=T+fim
        aud+=f' -i {musica}'
        ac+=(f";[voz]asplit[v1][v2];[{nm}:a]aresample=44100,aformat=channel_layouts=stereo,atrim=0:{TT:.2f},volume=0.32,afade=t=in:d=0.8,afade=t=out:st={TT-2.2:.2f}:d=2.2[m]"
             f";[m][v2]sidechaincompress=threshold=0.02:ratio=6:attack=30:release=500:makeup=1[md];[v1][md]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5,apad[a]")
    elif narr:
        ac+=";[voz]loudnorm=I=-16:TP=-1.5,apad[a]"
    maps=f'-map "{prev}"' + (' -map "[a]"' if narr else '')
    sh(f'ffmpeg -loglevel error -y -i {B}junto.mp4 {ins} {aud} -filter_complex "{";".join(parts)}{ac}" {maps} -c:v libx264 -crf 20 -preset medium -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart -t {T+fim:.2f} {R}{nome}.mp4' if narr else
       f'ffmpeg -loglevel error -y -i {B}junto.mp4 {ins} -f lavfi -i anullsrc=r=44100:cl=stereo -filter_complex "{";".join(parts)}" -map "{prev}" -map {len(ov)+1}:a -c:v libx264 -crf 20 -preset medium -pix_fmt yuv420p -c:a aac -shortest -movflags +faststart {R}{nome}.mp4')
    print(nome, 'ok', round(T+fim,1),'s')
A='/home/user/claude-first-pr-demo/diva-desktop/app/offline/audio/'
ALVO=sys.argv[1:] or ['r1','r2','r3','r4','r5','r6','r7','s1','s2']
if 'r1' in ALVO: reel('reel-1-primeiro-paciente',[('mulher-choro',2.5),('mulher-neutro',1.9),('mulher-falando-ansiedade',2.0),('tela:03-sim',4.0),('mulher-falando-tristeza',2.7),('mulher-falando-alegria',2.9),('tela:02-supervisor',5.0)],'r1',musica=R+'trilha-r1.mp3')
if 'r2' in ALVO: reel('reel-2-silencio',[('homem-neutro',1.5),('homem-apatia',2.6),('tela:04-sim-pac',5.4),('homem-tristeza',1.2),('homem-raiva',0.9),('homem-vergonha',1.0),('homem-desconfianca',1.6),('homem-falando-choro',3.2),('homem-falando-neutro',3.8)],'r2',musica=R+'trilha-r2.mp3')
if 'r3' in ALVO: reel('reel-3-cinco-escutas',[('mulher-falando-neutro',2.4),('tela:02-escutar',3.3),('tela:02-mesa',4.8),('tela:02-estudo',3.6),('mulher-neutro',4.0)],'r3',musica=R+'trilha-r3.mp3')
if 'r4' in ALVO: reel('reel-4-casos-classicos',[('mulher-falando-desconfianca',1.0),('menino-ansiedade',1.3),('homem-ansiedade',1.9),('tela:02-biblioteca',4.9),('tela:01-inicio',5.5),('homem-falando-ansiedade',11.0)],'r4',extra_audio=(A+'ratos-fala.mp3',1.25,10.5,14.7),extra_rotulo=(14.6,25.6,'Homem dos Ratos (Freud, 1909) · fala gravada'),musica=R+'trilha-r4.mp3')
if 'r5' in ALVO: reel('reel-5-todas-as-idades',[('menino-ansiedade',2.5),('adolescente-neutro',2.6),('idosa-tristeza',1.9),('homem-falando-apatia',2.8),('menina-neutro',1.7),('tela:03-sim',4.1),('adolescente-falando-neutro',2.2)],'r5',musica=R+'trilha-r5.mp3')
if 'r6' in ALVO: reel('reel-6-supervisao',[('mulher-apatia',2.6),('tela:02-supervisor',9.0),('mulher-falando-vergonha',2.9),('mulher-neutro',2.6)],'r6',musica=R+'trilha-r6.mp3')
if 'r7' in ALVO: reel('reel-7-o-que-e',[('mulher-neutro',2.2),('tela:02-biblioteca',4.9),('homem-neutro',1.5),('menino-neutro',1.4),('idosa-neutro',1.5),('menina-neutro',1.4),('tela:03-sim',4.4),('mulher-alegria',2.5)],'r7',musica=R+'trilha-r7.mp3')
def story(nome, tomadas, frases, musica=None):
    for f in os.listdir(B): os.remove(B+f)
    arqs=[tomada(i,s,d) for i,(s,d) in enumerate(tomadas)]; T=sum(d for _,d in tomadas)
    open(B+'l.txt','w').write(''.join(f"file '{a}'\n" for a in arqs)); sh(f'ffmpeg -loglevel error -y -f concat -safe 0 -i {B}l.txt -c copy {B}junto.mp4')
    marca_png(B+'marca.png'); ov=[]; t0=0
    for s_,d_ in tomadas:
        if not s_.startswith('tela:'): ov.append((B+'marca.png',t0,t0+d_))
        t0+=d_
    for k,(a,b,t) in enumerate(frases): legenda_png(t,f'{B}f{k}.png',66); ov.append((f'{B}f{k}.png',a,b))
    ins=' '.join(f'-i {p}' for p,_,_ in ov); parts=[]; prev='[0:v]'
    for k,(p,a,b) in enumerate(ov): parts.append(f"{prev}[{k+1}:v]overlay=0:0:enable='between(t,{a:.2f},{b:.2f})'[o{k}]"); prev=f'[o{k}]'
    sh(f'ffmpeg -loglevel error -y -i {B}junto.mp4 {ins} -i {musica} -filter_complex "{";".join(parts)};[{len(ov)+1}:a]aresample=44100,aformat=channel_layouts=stereo,atrim=0:{T},afade=t=in:d=0.6,afade=t=out:st={T-2}:d=2,loudnorm=I=-18:TP=-1.5[a]" -map "{prev}" -map "[a]" -c:v libx264 -crf 20 -pix_fmt yuv420p -c:a aac -b:a 160k -t {T} -movflags +faststart {R}{nome}.mp4'); print(nome,'ok',T)
if 's1' in ALVO: story('story-1-treinar-escuta',[('mulher-falando-tristeza',5.0),('tela:03-sim',5.0),('mulher-neutro',5.0)],[(0.3,4.9,'Você já treinou a sua escuta hoje?'),(5.2,9.9,'Um paciente simulado que fala, reage e muda de emoção.'),(10.2,15,'Divã Psicanalítico · link na bio')],musica=R+'trilha-r1.mp3')
if 's2' in ALVO: story('story-2-todas-as-idades',[('menino-neutro',3.0),('adolescente-neutro',3.0),('idosa-neutro',3.0),('homem-neutro',3.0),('menina-neutro',3.0)],[(0.3,5.8,'Pacientes de todas as idades.'),(6.1,11.8,'Cada um com rosto, emoção e voz próprios.'),(12.1,15,'Divã Psicanalítico · link na bio')],musica=R+'trilha-r5.mp3')
