"""4x зголемување слика со Real-ESRGAN (RealESRGAN_x4plus.pth, BSD-3, github.com/xinntao/Real-ESRGAN), локално, без интернет.

  python3 tools/upscale.py MODEL.pth влез.jpg излез.png [--crop x0,y0,x1,y1] [--width 4096]
"""
import argparse
import time

import numpy as np
import torch
from PIL import Image
from torch import nn
from torch.nn import functional as F

ap = argparse.ArgumentParser()
ap.add_argument('model'); ap.add_argument('src'); ap.add_argument('out')
ap.add_argument('--crop'); ap.add_argument('--width', type=int)
ap.add_argument('--tile', type=int, default=256); ap.add_argument('--pad', type=int, default=16)
A = ap.parse_args()


class Dense(nn.Module):
    def __init__(s, n=64, g=32):
        super().__init__()
        for i in range(1, 6):
            setattr(s, f'conv{i}', nn.Conv2d(n + (i - 1) * g, g if i < 5 else n, 3, 1, 1))

    def forward(s, x):
        xs = [x]
        for i in range(1, 5):
            xs.append(F.leaky_relu(getattr(s, f'conv{i}')(torch.cat(xs, 1)), .2))
        return s.conv5(torch.cat(xs, 1)) * .2 + x


class RRDB(nn.Module):
    def __init__(s):
        super().__init__()
        s.rdb1, s.rdb2, s.rdb3 = Dense(), Dense(), Dense()

    def forward(s, x):
        return s.rdb3(s.rdb2(s.rdb1(x))) * .2 + x


class Net(nn.Module):
    def __init__(s, blocks=23, n=64):
        super().__init__()
        s.conv_first = nn.Conv2d(3, n, 3, 1, 1)
        s.body = nn.Sequential(*[RRDB() for _ in range(blocks)])
        for k in ('conv_body', 'conv_up1', 'conv_up2', 'conv_hr'):
            setattr(s, k, nn.Conv2d(n, n, 3, 1, 1))
        s.conv_last = nn.Conv2d(n, 3, 3, 1, 1)

    def forward(s, x):
        a = lambda t: F.leaky_relu(t, .2)
        f = s.conv_first(x)
        f = f + s.conv_body(s.body(f))
        f = a(s.conv_up1(F.interpolate(f, scale_factor=2)))
        f = a(s.conv_up2(F.interpolate(f, scale_factor=2)))
        return s.conv_last(a(s.conv_hr(f)))


dev = 'mps' if torch.backends.mps.is_available() else 'cpu'
net = Net()
net.load_state_dict(torch.load(A.model, map_location='cpu', weights_only=True)['params_ema'])
net = net.eval().to(dev)
im = Image.open(A.src).convert('RGB')
if A.crop:
    im = im.crop(tuple(map(int, A.crop.split(','))))
x = torch.from_numpy(np.asarray(im, np.float32) / 255).permute(2, 0, 1)[None]
H, W = x.shape[2:]
x = F.pad(x, (A.pad,) * 4, mode='reflect')
out, t0 = np.zeros((H * 4, W * 4, 3), np.uint8), time.time()
with torch.no_grad():
    for y in range(0, H, A.tile):
        for c in range(0, W, A.tile):
            h, w = min(A.tile, H - y), min(A.tile, W - c)
            r = net(x[:, :, y:y + h + 2 * A.pad, c:c + w + 2 * A.pad].to(dev))[0].clamp(0, 1).cpu().numpy()
            q = A.pad * 4
            out[y * 4:(y + h) * 4, c * 4:(c + w) * 4] = (r[:, q:q + h * 4, q:q + w * 4].transpose(1, 2, 0) * 255 + .5).astype(np.uint8)
res = Image.fromarray(out)
if A.width:
    res = res.resize((A.width, round(A.width * H / W)), Image.LANCZOS)
res.save(A.out)
print(dev, res.size, round(time.time() - t0, 1), 's')
