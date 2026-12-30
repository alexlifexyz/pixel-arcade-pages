// assets/rom.js - 电梯大战 离线自包含 ROM
// Deflate 9 高压缩 + Z85 紧凑编码，加载时在主线程极速纯 JS 解压，无网络请求
(function () {
/*! tiny-inflate 1.0.3 — Copyright (c) 2015-present Devon Govett — MIT License
 * https://github.com/foliojs/tiny-inflate
 * MIT License
 *
 * Copyright (c) 2015-present Devon Govett
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
var TINF_OK = 0;
var TINF_DATA_ERROR = -3;

function Tree() {
  this.table = new Uint16Array(16);   /* table of code length counts */
  this.trans = new Uint16Array(288);  /* code -> symbol translation table */
}

function Data(source, dest) {
  this.source = source;
  this.sourceIndex = 0;
  this.tag = 0;
  this.bitcount = 0;
  
  this.dest = dest;
  this.destLen = 0;
  
  this.ltree = new Tree();  /* dynamic length/symbol tree */
  this.dtree = new Tree();  /* dynamic distance tree */
}

/* --------------------------------------------------- *
 * -- uninitialized global data (static structures) -- *
 * --------------------------------------------------- */

var sltree = new Tree();
var sdtree = new Tree();

/* extra bits and base tables for length codes */
var length_bits = new Uint8Array(30);
var length_base = new Uint16Array(30);

/* extra bits and base tables for distance codes */
var dist_bits = new Uint8Array(30);
var dist_base = new Uint16Array(30);

/* special ordering of code length codes */
var clcidx = new Uint8Array([
  16, 17, 18, 0, 8, 7, 9, 6,
  10, 5, 11, 4, 12, 3, 13, 2,
  14, 1, 15
]);

/* used by tinf_decode_trees, avoids allocations every call */
var code_tree = new Tree();
var lengths = new Uint8Array(288 + 32);

/* ----------------------- *
 * -- utility functions -- *
 * ----------------------- */

/* build extra bits and base tables */
function tinf_build_bits_base(bits, base, delta, first) {
  var i, sum;

  /* build bits table */
  for (i = 0; i < delta; ++i) bits[i] = 0;
  for (i = 0; i < 30 - delta; ++i) bits[i + delta] = i / delta | 0;

  /* build base table */
  for (sum = first, i = 0; i < 30; ++i) {
    base[i] = sum;
    sum += 1 << bits[i];
  }
}

/* build the fixed huffman trees */
function tinf_build_fixed_trees(lt, dt) {
  var i;

  /* build fixed length tree */
  for (i = 0; i < 7; ++i) lt.table[i] = 0;

  lt.table[7] = 24;
  lt.table[8] = 152;
  lt.table[9] = 112;

  for (i = 0; i < 24; ++i) lt.trans[i] = 256 + i;
  for (i = 0; i < 144; ++i) lt.trans[24 + i] = i;
  for (i = 0; i < 8; ++i) lt.trans[24 + 144 + i] = 280 + i;
  for (i = 0; i < 112; ++i) lt.trans[24 + 144 + 8 + i] = 144 + i;

  /* build fixed distance tree */
  for (i = 0; i < 5; ++i) dt.table[i] = 0;

  dt.table[5] = 32;

  for (i = 0; i < 32; ++i) dt.trans[i] = i;
}

/* given an array of code lengths, build a tree */
var offs = new Uint16Array(16);

function tinf_build_tree(t, lengths, off, num) {
  var i, sum;

  /* clear code length count table */
  for (i = 0; i < 16; ++i) t.table[i] = 0;

  /* scan symbol lengths, and sum code length counts */
  for (i = 0; i < num; ++i) t.table[lengths[off + i]]++;

  t.table[0] = 0;

  /* compute offset table for distribution sort */
  for (sum = 0, i = 0; i < 16; ++i) {
    offs[i] = sum;
    sum += t.table[i];
  }

  /* create code->symbol translation table (symbols sorted by code) */
  for (i = 0; i < num; ++i) {
    if (lengths[off + i]) t.trans[offs[lengths[off + i]]++] = i;
  }
}

/* ---------------------- *
 * -- decode functions -- *
 * ---------------------- */

/* get one bit from source stream */
function tinf_getbit(d) {
  /* check if tag is empty */
  if (!d.bitcount--) {
    /* load next tag */
    d.tag = d.source[d.sourceIndex++];
    d.bitcount = 7;
  }

  /* shift bit out of tag */
  var bit = d.tag & 1;
  d.tag >>>= 1;

  return bit;
}

/* read a num bit value from a stream and add base */
function tinf_read_bits(d, num, base) {
  if (!num)
    return base;

  while (d.bitcount < 24) {
    d.tag |= d.source[d.sourceIndex++] << d.bitcount;
    d.bitcount += 8;
  }

  var val = d.tag & (0xffff >>> (16 - num));
  d.tag >>>= num;
  d.bitcount -= num;
  return val + base;
}

/* given a data stream and a tree, decode a symbol */
function tinf_decode_symbol(d, t) {
  while (d.bitcount < 24) {
    d.tag |= d.source[d.sourceIndex++] << d.bitcount;
    d.bitcount += 8;
  }
  
  var sum = 0, cur = 0, len = 0;
  var tag = d.tag;

  /* get more bits while code value is above sum */
  do {
    cur = 2 * cur + (tag & 1);
    tag >>>= 1;
    ++len;

    sum += t.table[len];
    cur -= t.table[len];
  } while (cur >= 0);
  
  d.tag = tag;
  d.bitcount -= len;

  return t.trans[sum + cur];
}

/* given a data stream, decode dynamic trees from it */
function tinf_decode_trees(d, lt, dt) {
  var hlit, hdist, hclen;
  var i, num, length;

  /* get 5 bits HLIT (257-286) */
  hlit = tinf_read_bits(d, 5, 257);

  /* get 5 bits HDIST (1-32) */
  hdist = tinf_read_bits(d, 5, 1);

  /* get 4 bits HCLEN (4-19) */
  hclen = tinf_read_bits(d, 4, 4);

  for (i = 0; i < 19; ++i) lengths[i] = 0;

  /* read code lengths for code length alphabet */
  for (i = 0; i < hclen; ++i) {
    /* get 3 bits code length (0-7) */
    var clen = tinf_read_bits(d, 3, 0);
    lengths[clcidx[i]] = clen;
  }

  /* build code length tree */
  tinf_build_tree(code_tree, lengths, 0, 19);

  /* decode code lengths for the dynamic trees */
  for (num = 0; num < hlit + hdist;) {
    var sym = tinf_decode_symbol(d, code_tree);

    switch (sym) {
      case 16:
        /* copy previous code length 3-6 times (read 2 bits) */
        var prev = lengths[num - 1];
        for (length = tinf_read_bits(d, 2, 3); length; --length) {
          lengths[num++] = prev;
        }
        break;
      case 17:
        /* repeat code length 0 for 3-10 times (read 3 bits) */
        for (length = tinf_read_bits(d, 3, 3); length; --length) {
          lengths[num++] = 0;
        }
        break;
      case 18:
        /* repeat code length 0 for 11-138 times (read 7 bits) */
        for (length = tinf_read_bits(d, 7, 11); length; --length) {
          lengths[num++] = 0;
        }
        break;
      default:
        /* values 0-15 represent the actual code lengths */
        lengths[num++] = sym;
        break;
    }
  }

  /* build dynamic trees */
  tinf_build_tree(lt, lengths, 0, hlit);
  tinf_build_tree(dt, lengths, hlit, hdist);
}

/* ----------------------------- *
 * -- block inflate functions -- *
 * ----------------------------- */

/* given a stream and two trees, inflate a block of data */
function tinf_inflate_block_data(d, lt, dt) {
  while (1) {
    var sym = tinf_decode_symbol(d, lt);

    /* check for end of block */
    if (sym === 256) {
      return TINF_OK;
    }

    if (sym < 256) {
      d.dest[d.destLen++] = sym;
    } else {
      var length, dist, offs;
      var i;

      sym -= 257;

      /* possibly get more bits from length code */
      length = tinf_read_bits(d, length_bits[sym], length_base[sym]);

      dist = tinf_decode_symbol(d, dt);

      /* possibly get more bits from distance code */
      offs = d.destLen - tinf_read_bits(d, dist_bits[dist], dist_base[dist]);

      /* copy match */
      for (i = offs; i < offs + length; ++i) {
        d.dest[d.destLen++] = d.dest[i];
      }
    }
  }
}

/* inflate an uncompressed block of data */
function tinf_inflate_uncompressed_block(d) {
  var length, invlength;
  var i;
  
  /* unread from bitbuffer */
  while (d.bitcount > 8) {
    d.sourceIndex--;
    d.bitcount -= 8;
  }

  /* get length */
  length = d.source[d.sourceIndex + 1];
  length = 256 * length + d.source[d.sourceIndex];

  /* get one's complement of length */
  invlength = d.source[d.sourceIndex + 3];
  invlength = 256 * invlength + d.source[d.sourceIndex + 2];

  /* check length */
  if (length !== (~invlength & 0x0000ffff))
    return TINF_DATA_ERROR;

  d.sourceIndex += 4;

  /* copy block */
  for (i = length; i; --i)
    d.dest[d.destLen++] = d.source[d.sourceIndex++];

  /* make sure we start next block on a byte boundary */
  d.bitcount = 0;

  return TINF_OK;
}

/* inflate stream from source to dest */
function tinf_uncompress(source, dest) {
  var d = new Data(source, dest);
  var bfinal, btype, res;

  do {
    /* read final block flag */
    bfinal = tinf_getbit(d);

    /* read block type (2 bits) */
    btype = tinf_read_bits(d, 2, 0);

    /* decompress block */
    switch (btype) {
      case 0:
        /* decompress uncompressed block */
        res = tinf_inflate_uncompressed_block(d);
        break;
      case 1:
        /* decompress block with fixed huffman trees */
        res = tinf_inflate_block_data(d, sltree, sdtree);
        break;
      case 2:
        /* decompress block with dynamic huffman trees */
        tinf_decode_trees(d, d.ltree, d.dtree);
        res = tinf_inflate_block_data(d, d.ltree, d.dtree);
        break;
      default:
        res = TINF_DATA_ERROR;
    }

    if (res !== TINF_OK)
      throw new Error('Data error');

  } while (!bfinal);

  if (d.destLen < d.dest.length) {
    if (typeof d.dest.slice === 'function')
      return d.dest.slice(0, d.destLen);
    else
      return d.dest.subarray(0, d.destLen);
  }
  
  return d.dest;
}

/* -------------------- *
 * -- initialization -- *
 * -------------------- */







/* build fixed huffman trees */
tinf_build_fixed_trees(sltree, sdtree);
tinf_build_bits_base(length_bits, length_base, 4, 3);
tinf_build_bits_base(dist_bits, dist_base, 2, 1);
length_bits[28] = 0;
length_base[28] = 258;


/* build fixed huffman trees */
tinf_build_fixed_trees(sltree, sdtree);
tinf_build_bits_base(length_bits, length_base, 4, 3);
tinf_build_bits_base(dist_bits, dist_base, 2, 1);
length_bits[28] = 0;
length_base[28] = 258;

var Z = "Q}E7x6H?ZPt?dxXBl1kZb/p!jFjY/0un%z:)S%ArkH5QC+KjV-H>rMdK$=Ah^gx$d0UV[CFcZ={:y2t)CcR-<KCNyK:ttw6aJ+&sKaWS<g@{n+Q^5kXoFg}+E/D1c(z<O+!Qc#OrDT&}K38{^FEC1Wwl!]a@Iwi!!Af4-Kp=qCrp=e0l5:Mwg59QVDLxAF8^W$$9PGUOnvYBaT%c}nx>${#MS[xeZnA3#/f1Go]9$d>:w.DE>r7KWIB{-2yeS+l[4/5Cbf!-*M!TBt^%<G[rtZ&]8dt}E[w)Q!=6NpOYk(h%Z^TJAPuN.M^{s$7K+Tjb[G:f[:B/gOf0vDvIO^Zh(ki9c3o#<f}mnTbtN@FQz*>VF)>Cch%47qycny(T<l1ToAjhJIWLS)^pCaq(=7/Y.s)LT}:FvV7mKyUaNwx+Tar#M4nL.{)}58swX2)5L}Z!1*>KW&#1QWz.5lG6}*K>f{D>c#J=?iM{D{Y>QozE0i->N&:thdK{yXGLQE[cug85Cv:)}thfCzb--cHDB{RHCQ!LP[AZEX2}!&oM[Vq@^eU(A>]6tlp>O-&E1f]eLn!E<%HdiB.k7DolwE*5wHsE7-uW-Rj1x+]W-NQ1N8w5iasG-l#ii}aJ6854Bip5@oO%ytE4F8@&yvQ<@IB-.e@$K-khs6gHtE[.tXgsY#.s87#Z?+OrtZsusQbOsA*c7Q2vCV$@GS[V}fox}0peQs^F.Y<wwbx}uCguOC{cGMUQxghh3R>T@<TsiMsZN^B^2Q-tn*8gC0bQms:>=Jfx2q<uqF<tnWiwp17z{0Vz(/cc3e8bXVEoIbM/iO#@)u(!!E<5U@fBdiM*P<*{wsJhdkFVJrJaImyUjX!!ozvbL.5+jiyL$Uwdg%GuC7oDMEQ583euPM==Ff3tvC$?3g7<i5!izU=<Q(h868?C=EoO!HMw(x#Nt#ZBUQdR-<JDDTiOgt9X&#*pfrn)ADF^w/}6.@^@0HJlY63f-SG6@)j+{H-eI+?j$5.u91a0>V1CQ#A9UlQaJo6<<)3Q/2?xa(Zg^VMGXt3<4XR(fCv{=sS7Jb0LzWZ>v75e?Ea.X)[8^-vxAa?zqhL.s^=HTtIpV/<?m4>Qp&P^)zS9Lz(86-xS>XG8<=LYb7GCyP3x{suHawa7Hj*XZYxM3WzfL<z4RKO[ktz#t4njHjb1hsEUYt>vzW4Xx8g{r.F.>gAtFnC=2xzEk*L{btKAEi<:5r$Qd3^NtsWJdJWAa5#v{HnDYFPFdJn2IzTc/%>s.?ZP(ehR4L0{lRiRo7/8h<cxOcM9Nv[.r]{#iEjIFFWiZZBCfo0wU+VDq/?<+[rh&tYE-dGA+b(?qMX1^/YF6D<{k+]-yGa^AM5r>REg^)xp0S!L4Khz/uQP9AXZcSiE@6oBeo-?iG+)<KT5$<Ay[&nzserzcT!drP81TDspx{>KT4KvR2PUjek){25*.(t:yW:/<26V}E>b&!pU9f[=V#kFcbzuX=8Vry&Ew?)6UL^A>2Pd:[ex]1=PP[yRl)B:uAek[eNt+RsRSP^@Li1e1oHyh9^xb$M0K*gOqB5dw-yXO)B/SOD/fPKr^C}U&/sL^I@HY@k=Z7R7wJ^:Q@Bh+RTW8/<0$F={Z.2$S%Wrn!7J}.V9Mgp/{z)o8p3kMXmW]6j-y8c}GTEKWA?G+4%B1S?%3-@P6Q{W@DF0f{D[Q{CD0W/E:v$^D-c:>}Y2o3{R&eNwXJP(B[rTW{iy6BwaMs:kv:X]}qg{==FHPCjPBEqPu)KL@=^%r>AyIoF=M313t}A8V/3y^JdP}6jx4tw[jFmh&4lufC+:iwG0CCY[lOy^.oNTX1Z.@-d(Z*+7UxGiu2WYkYbcnh@<Vv&G1&>Tt}*5BX8QA1&eE[Q7l*FJt^eH&WGT*9lKK!GOl-].)6*@^.S}$$s:nAjU)Z27idx/*3M&ZI>!Y[0PiRfD.ws317NuScXnZit}H@+]2yt?co.Mc.s(#ZQEcQK:.XVSVCX=oR.BB@.tr6g.:?/GX=LDI/fSjz].HAoZ6?Te-G]lq87m2ULeC#.>F8LQ9++APQW>vKIQq5u+UXp}GpzL/tbhKH1jg(D/xtaaEPsq*!!CB(xk*+%[DY9tKg{#LzQ6j0KINBpGqfoJ2w:%R}a6FKd&>ikRI-io/ApB:5=N}$0A)6RoMHCs2a}ut-.1eMoGYaRy31+)h2>FEmk]IH6F{p/cTCeo[u]6YH9^tMM5jj@ItN-Hw*bl3/COE6@-tkK-gME9$GT4jmc>N=0C:9-6HuTtci0*$(1rrF9-3zbSS4WB>sJ6<L:*-CX3N%/S0f&7k5PvdTFBbrhR^I4qg0qrO^i6EEA)bT*fA@LHHn8JFdU52Fl?192UMqAQ4mQy:UF@@l08Ktsb%i5k1})kmC/E(mwcK+tvUQVpCO?t6vQjR?.6vqjKyYXfl!w4KvTg+!bK(lr*f0i4bmPT$L6n-3yJ#8aCG!<1zBlvTttNw(3gTy[4D04Y.8HzzA5}y}l(H9sjj48Kj76{/c+YWA[A>EpxiU[xQQ%#PhfpT*T7$@HJyz(pAw=*)<byIxP<KEt^rG:(X^bEO.1V*T{*esUZ8KzCC(Q0-EU)F.em]%w58^uPf9g[PDk8k1@@z)zEGYV)77GGhK++:)}Fl0m=m>]P^c(7!sJ{WMpTS/-f([d5c+*)&2-C9)<$plU]e?YC{-RD{o*/Hp7uphul{7GmGOY:d6#hV#d&(Ss>c%M-{=4y}&c=OdJVQSHvB&p?k#eZMDj3[)w/t$hj+GQQy^DJ)2v!c/4T=PNfb9{M2LpIy8t#:@WM&+o&nrOpX}(r0}3W3Hv:ah@^bgPSdc$$x^k{[n/X=@Fmc&mPH^$bv!5SH@o@F7I-!97(4k<{v5iL!A&{PXKycTc?CM%Z8R{Ulfmw?nM0BnaRq7BX==oXW]x^k<na8&fl.-Ry%NrAVXt%=/m4kNYa]K)!0Dj<TxZxCi9a4wcK1h)FhjHF&M&:U^<GFtxW@#=bE*yN<r-B{dAD$Uy%+&X-+6&Y#8QsP%@xD$@v+KO+Ls(9p=-]$=e13jDa/i2Z<^y4&kH$of^C8RDv(+<YYU]aLZI4kbU2+iM-iJS8TDKcc]7:*O{a%[Egl&4lkUBDhdGzYx(1wi!E@7HxJq9VGAEWlMt[u.?:gjF=b^rqgeIVHPhGV7o1kM$0qMc+5)0Y(831(f{z1kKTv1(gaEIGStc6?8]p3%&agJ/aps3Il1z4+=N=^yVs:s(R7%lc{@Z<kO}i%h2HgGSBQOXdS-d*Es?v@d<H[>SMo<Y[-Vo}>$Ck6rAt@Oe=GWFA3XU7O6W8C(:AK.fDuSM+&F/n3)N16OrU5vt3EFnLC2m)Fm7QB.A><K1uc@2&q.l&9IhF<nER[N6YkU*LGFk5=9t)vO(Ht(2{INE$Q5aPbr/IppRhdlC7S.w@/lS>-*C:f1-d(cvtlhOrhmvG3nK-XifeiQ}NQX-YPp0M?fzN]kXeyvQvto:<$wL}K48m}5C?NGB&[}wjrb+=?bLjLW)CzHD^acK<xZw-rZJ!.=DW:@.ivU:mjPOCtB[*zHw7vEw*@pUcy)d9lWifv}Nud?Vo#:r[[Og*il{QH86whsSk0PCz#S^mpSc!8=kc*t@jqHuYbJ:8mLI[mXTVgloOmr>R<[<3upqE9!!){R8n2TJ*h{J8Jvif9^9^6iPh:<gBDBtEDDjay%OR<NDo?If0^SX.EV::PwnQ8<J]1Cj>2u=)T3s8&ivKZwFS(zr.<=xv!F/E/Uo!WX1Yu?i>t=m>=P@epWD#j/iv^&i33[hhgeE}(bPT))&BLafd%9s+8yOof&Cg?.}{}.eqtEU.[LN7c#?){HJRBbDxxK7w/2fQ!y0RKv%2$z/x&f[}(X7#-/vJL/WI(%d7zU8{7000HM2Y0x)/rhZ()Ss(lQNCk3Cmo:<zA(f1FhivD)CT){2UyRllUMMZfjKCD4[u{!(h6Wz?>OpB=u<[.Aa.Iz(qvIHN(vydez@B*[:[Wyi8aJLTaBFC:}DxZIP[K>OJxNP/3tFjun}T)4mE!QZF*gW27ZQwi%cPbDsz9IDIPTf6}e+c]s0v:$ww8swv&ZbrDNT1sVo%7<ecuSg-*(Wz&hbtCNu[70iU+Lg]dUtz(?jeebX]f@m+]kRZwI%8#U?O#HMDqM&c9=CQ[fsED&j:@j*9E[+PR.#[vrwfyDQY0HQ&RTils=CO<P1HOGFJY^0iE*hL<-cAq=zaYPWq8&btyi4>)C]m3XT-Un}}l46ty91iJKxUmB80^Kz/5MeR!jCp>WJ<DWkgOGVCBZNee$}Z![9)c?m(S*{sMU#MozOvUGHlTWS6{1wGc}LsYR>B>DVtQt9=MHoi:U>}3>Ie3ncTEeYE+HHm4f[]B6%!q[99&laR?Y5T:WR(2u.iln14p2LGBVt@=zNDVy>i/E+(0?Ws>R57s/rxrs$v8z/{55szCnG*pUM9QOEyxQC*+N45/uf^^Ziy<JowGcz:mYK%m2<41WQQsQq<3+gq5HvjhOo9Ljx9gf($iZYu4Ig8x%A-1UJsip#@KCtu=FGhkK*LsS8bEiYk8rgzl<<uYaJ.nUaR45=6y%M1Bp/N7QBKskeU%i-@}2:I}wRn/NEziK?XKHR!rHH{}r7$5AppxRjvZP>9c/[ficx.%zVIXxWJ[j##OFbDL=A=!ceVm%wj1zmXQ#0MvSy62xL[wqqsceY]v7Pujq0:CViOi1!O!B.ri4Dj]Nu%m0lfcgAz1+rWT!vK][mN8z:zQgb=Q)^-C3/(6p@=R.wf41:m9qFYu[Vvx+i::1D6F4?/+7/4wj<Z5&<ZXaM2:-9A:Zq}43o(kqdvC2xE@$mKrApACcMD:BSi[ZrCMZ^tKIxUH!y?4drsb>B#?3(iW/eLmG^Q.Co(Vgv$!(UJmy)oqI*tDO6X(iwt%x0Fp]9]wT(9gaP)rgrCk+czqK?z0DHWdo2*cd<V(HUMM->+JJx8Ywr.Kw{&vU1Dd?=N8Re7k5VikNY3kOIZ:g{+q:IYhe$8D]L.TF*:Z.%=<-G$H^5[B:pBVwKfBf$3q&2=5L*FuKt&yWraY(7[NSoXiK$RN7L!NVQ(Fim}:&Sy5P=GyclFJHXM^k[T:@uf[jD8b$gUC3@UyH:17JA?ZqzdBHW+AE[LcLe1qA1sqFH[4skSmn^qrkHUMzpxw9K%CUo]*p7=LEH1s^rO$G:{hBZr+$QhGc!fcB*bB]vU}A*P[Qcd6+]r]bA.F93c<GL>Y#rz=sB$*D]mA=f=n)ToYoZ3N}qW=5b&CTE42)pkrZzjYF0#yFaRSoth9jLfXykOb[%s.PQ8iYT[SrNN0Zz@d:2ld/se]z{K%xbG9./wIC05iv?eU=kOZGgYfa)8fG4)Gb<t2cNU[-P%o<{iO*eSjg@47m=W+wWq%hEa%ZbC:z{6/A?TD]o4F$-qmp+ziY8a+s[P!/OKe%l6C?<gi0GgKS!0Vw^9msb)q8iKBtS3H-J5N9{h8B20Uz:KI)GjsigLffxHth=-vp%4+AREpqRu3EbuwJm!EUpllijbHr-$Yx6?=s*5b6hBu-TQA<O><1yVA5U-9lU4/nCBu7yu8zh1cuE<mC3j91^X9dX-mCYd-ery=p:uGSGG!fojXQqmRv!4%k{^f@4o=JHDV{du:l::oj83F]G][o+XbeQx}0GO*GuY}o2Y]r..AviF&O?@x5]JnqK-/VC^ANQzWsjx}1+}&]?iDBqN:3&hnrhRFi$/XtPIAN8tyAYVBTkC:3/&Y}Q.T=uv@ix1KrP*SijftB$lcN4uI2!Mi0<}O?wAT6Qi-OzWQCK[shot1]kfs]4++mJOs{QE.zFS?]D^UYeA/.Rw3I-pB9VTJ/U#1Gg*wwOB6:g-+RA+U^:5jVDkRg/9%#Ujfvw=MtfoaT}Jkxe342B3o530X@hHvqS.1]$p7N(CfXZk@4WW-Rv$BPwQzH>mNRpc:cuvRhhn=:)8+$+rpvojAmedLI/$D<-:FZ-h=@cOxQx#j&!qb+QGy8?/BWoymWKuig(K^PVDZy>B6T{7fkBIjz?{^iq4yK2Hv=s7iVRJ1M9$M^Iy/7BcIU@}=p^YSJAWBHPKo}DYaoWQEYYb*am96ynqv*G7H^GM1i5py55DmVPI37O</gjBXZN37jS@Nbb[yx<On]0cCl@V{<jCger2y0rAxoC2lhGXN--K1=^76)r4tMLRQkuqflNZ5IfX*ljDh8w}iSLS)[X&63F9[=+4XE^{}9csF8k<mJC!(rQf!=27YI-l@k*Q5}dTd^c?FL)oftubN2e<QxOE!Yz0rhfL%g(+x=3-QR:3(&[Uu/]M$Dz)LrsE6t}t3+3ZczTLv&gRn&+xBwEFk-R!5:UwUO8(9BHm=f1HQ5(.CIDWAeeTzwkuCFv)prlKZgM3IXlxUP:BM0dV[UVqM#F7G.Ql*:FLRVv]^i(ao*ZI>amGJZQ.7Q-p>ugYntAz!1sNqnyo<&9Wn*jPIclQO?7GGPS9cQ8x!FT[J?gO*/{D3Hc7z!i2s$6BMcUSA49nnxI.s]1d<2P!%EkXz7hZN1@uq]Rc(C48+(OlFJ5C!LIZ-[>fo=5bxM)[J53k&/r{%pvA?.oV]9JFCOBdM6kwl-6-s1kGti7wA/QTk(GTv+e)nO26GsNS*D<)muJSx?.=VwZo/<jO(1YBcEhc0=G)V%kA$Z7JnKNbVbXl16vGSDM>nA)lxh[%fD(D*79oRy!]q@LY>0O>&rw=qWo{9vLB-sy3UN%u1L}PaSqneLt9u<e[!S]R*Gcy7%0204c/@=pq99NjdlgnfRYdR9KxkxBI=5onp8@]o.4nEMM+H/!94ep&?u+?/R>TXOT^9}<[d7(IUCf$KpoX#?A@vB=]J0A@3kRX9r^z>?Gmycb^ZiiB.*=QXZu[d9R0^o7Ci)@U:!4thZeaH>%noh<2m>FMWiHEw^cuWbuWSmrz[Za9/L$-<cRVTYCj{(r@*Xe9{1OJKcTjqE{089SC2wdgo(4ItErO3Po4yTuT]isorUr^p}iLc)nVNesD*:b+@MOI<I$PBC=dmT]l6Cb%N22=?Z(n6ZMlJDr[qT[UMUzwMO<p.O(YNAeUiRodhR<QZkdjnn0ecJP4NS![R6^Bt9/<S0^mUN/!U:Tl%kPe8@?>ioj-*t-/%vOQT^pK@Q%%REW7b[?LBNR*r%opAQYE-caukvAZXsgZgL4#eYGe$Zt]cS7xJz*pV}9Z]1Ol)n?>5)>DaY[j?fUzmK8Fgt1S8gHv1!>7%jKSjI:TN7B1d=96YE[>?N!z&&?Sa5Pe*QPA2H8^t}O/#ol/:7Mt6QEVZ!mnOP/3(3j]re1K/x&-}oxZ7y3eloY]OmiDn)U&gw1XzFeDwpbTRIu@rv:Eoz[dr>S9(RRjx!M9G3fNDZq9E=?[).Y)y[CdUxf&@<K30Lq#!D0U})d0/W(g&u@1O[ANYdIcdQ]8bH)XtsN=cBX4Sn0h$a=kAML.]!xjp1<8(vP{6-E8uK]zdWv>qv:/hFA%*cYYoBXEKBWI[D1#/lPfqKSAy}XtYKRoP@<[liQ$7]4u4:IP>Z?d=$l#?Z[2Vk{Vc+AeTUA3Xia<ck^0SpSOJ=Ui%gy6=Vb4dx+vY?p*y8eO0dZ?*z?m.V&qxx9TR5U+U?HhiweN?eLxKsp@smA^J5.&@J8+%[A:!u2IrUHiL-^8rBiymo(@v]?)n@KQDF>mN18Tl5aj8$NB9BJDx^wXZU<MwU2NVX2<s+yBN<9RY8?]D01g?EUQAj1<pO?idjkjQ^^&u8?Nj#i?Tm-Qt:UVS35k$XA3V%>L54:y/W@U-o1y41N*}GWG9iTP>)j!/]^F5@wVf7iE-U2G1mZIaN&Sz0<VplstWRP..Pu{3M/?dHaLli$=iV@dF$!syODad%(Q<zdT>@q+C-iW?h*m!RlB1[>M(6s$hA--RdY{lGs%FW*dq4oLbq}sLO]N<p(5[*yJ.Y:E3lk@z:ep{B/Rw)>g75Hn&8vg?]Vv{jM9f+dwy1HfX-!v3YUXk@byzg?te@qO+3pR5($[hrvKWixP6b{1+KU^q<COy[Hux<DKMgROR]XDppC>{2%34&BW9=+jkYvs#xEj(H^<!rDFI)c{fUG-JzFp49AN>9w)0j[X/4I]#{E%RUJFW4AR9svN8ofz!-eZ4B!<H#)O#jMEg{xD(36X4r0=9I::]=AzNz{VZFI*o5RjG[)&U&fp1zFsHL1DXB+eoGdFI?FIVyJgN4il).IvSNfV@i.5d%dCS13@%m)%cWhSs?wyDRi@Yu8)SWQ<svq!ZT1+XZ?2pELP-vy6)J8g:+F}8(blkn!>CMbv%xrr34:K^opk[9w9LlHPfXZU6Zch[(ZM{+n%WRD^RyuDTqo]}V&wyT5am3Q5nkH[{qym)=S1L(=5Lv=S&d*:Q/q!Nn9J=+W=NV?fv:I^a}aCp10sp)!k5:ZpZBLA@Rw6}*:lI246k#SbRBl&uLIo{pux2QEHrP@!qxvz[t+gtw}dvW+F*U)R>c9CIEF}u3C9Z)^tC&X-YMh:kq9#EFrZ1M?J-l?#:G:Ne3fO9V1=KCoqb5^mkq6}1nMO}}b*ePy/+qZN$BVkKdUIY8eq>@T4vAjd*&:SI=QQ?tMTjZ-iVss>VUU>3zCiBuQwTX!-gNXl^J/[lDv}J-(i2}.uV??{^kCO0]!kwj]P*p1q6L(r&Mr/a[tzGyy+/qgyL5@RajYZ^[vV[dUkBzXLzFZfQlIdBDtrx{{*[>(l>qeIuqZ!a:UxGj1Ql{*(WxfA8<!^X1ue}5fa&Ptqup(NqVY>Vtj]U-ge$K8ujJ8=$z3zx%<&3@6E-:V*<ASI@l3D&1l/V%cEQ*dap2q/yc/Z60>mq*X7@2y(4aq9lbJrSis0:aKr0x/ZZ}S4?!eJEQ&#QLE:Ofl]@T>m%gBaSw6wRt]D%J)]/qZ@#venv}6dxI<Qs@%!h{fsgakh@ian%cOw7(2j@wuf5=V>f9yD+z//?ZXj#d/l9owNH9T[Oh5ArK(aJk7X}cOM/3f/Me%}YCv*NV=0KSMf7BpNZF<.A]7L<M@r-AQ)*5SW^M=Vto8*%Kc?KR5E[G.&ug)8?%6s-E(aA}(Syt25]Kx@JaWmWi[IcQcKIp(tq*@@^q?3O4B/tNeiI^L?Kia2S^/mQthbgZS?TQuRX2QQ5mA6Et[Zjzru+=1Eh:#i5dFBU}jLTy{<gtck9+//@?DNv]nbwMT?p6dpX]NSEfiW]W(fE&J-{12{ukKJb[4OzID+lierAzRE[4ebYg}PVnD73[AZK(ET]OXe+%1Ts5os4>0Ey[cxyeotwW{O3g=*n<Mf)>U2HI(([O?ypiX:85DozYEi-S1YOI*Yaax^IP%(?Z0yZolwI<Eparyomy0cF}-JMTx=TD[eW<R(1THm$om-Pt{i{QDjm@nX-esHXHn(eLV?>RNFh?kg?w(F5.grP6:kI]>e89QI[HfEQU?A^ihB0E[AJjY5+I3rv^FXu!nU6[]:{7csnYVfy<n:@wTp0)F298b%N2?@4[bxSc?Bcj+7<Oy$}/>d#TA0LLzU$kMgzQUM1rfUaDOGxOZ7SLI3>DKyWWD*=%sMApu<{G<=jeXO*Gbg1UrIESLE3B-^3u:NGeC(XzKUyEZ(:)&RIyZ%JbY+rq@!f2h>gD!NG=Q462*dh-KXenaaQzEJpEOk9elGdWwyqV4oS[CB/-XV+aRZDkYTO/J-YKZS{tyDyVm[>+6bMV[A3?-RCbK0BxkPWf<hC[c#</GFJuUYHuqe>7*6OQl-J3DddHA:GjA?k9O*9uI0sil]:^.TqioyOTjvSE71VN0X/dvg#XyalD(]-MDFkuS$f)O=wXL{3pkkPn7v?FCQ3pyQ46Br>ZvLamv+y]}U!Z&L6jdE%WN%LlRDDJ>9?.=&1w!oNpf<]UoO6K#EQz&UwJq!}-br]6=az=$BYO3vbZlabkJBK*MC9^/7Q@Y3<)X?-8T6Kab!gJ1al4qH&UG!>%DEG)zu%tRIjqoHhu.TJ)Gc:isYe:UPdL6VdCTfGyX#{=^j<gL9i2]zC8Mcv!)(FYOD^}C/*mR}MvW3a+y:!o(R3fGDj8qA+:j..B^loF$di}F3ALtoJs>Q+-/lHHR!4]M4*gNYV!8+:hn)tY<U}OI:XHaL0)Q[K4SZz}:Eql$P7=mUtcdX!&!NpsqkcoV^F4krqs%gopi.Op1r?i!=E]^ID+ZL+P[>Z*+O2dnfCF3MTHMij:bjc&sbCl(%=nk@yW}gTesdq7MqcEnVvM1*VUYILs:NW}vj7+D+8CK&}4hdhR[uIB%[g*JH%J-BZ.2H9CIqzIJnWnZkTe)Y<[{@Ezkr?yr6$3P(iZeALs5>PT]sLTvDvx>!XpbH]A^eXcx#g3-}Jc6#uU}MVm!B6#laGRSCXL9voN<X(RgP^KfP}vhup^Dc<(/Fi}s=avhO(/eS4^HeSZvuaYnjb3hI2%l0D]+(D]{f/6$H-d.e{k+7D?)6)DZ8iEw-?I1LW%Ss3StIkE}sX?<L>g.XCQP+d{DlA^D7rv04DO5Oum}a/n=+%)VTB/6Aq$jo1f*>z}L]de}>4mt2AsNZun$!mt(w8Icz$D)*%7McH>UJfKWtFjALrum<do2)4WLciyfo={sp888aCDH>i]NM$eAQ^7FMnke<HfFj%0)y=h3[XiIBwRKNYs$V<({+sX4fVZiHW^12qnJqZW=G9fE1m*P5@P^qy3V.m%Zs7=6hEPO0kCUi:oWgb%nGv[ZCGNtAT^@wW.sEJruPcGeoM()2!A2y]7f1RWPm3][hTovDN+X!u=KCA:*qx/G(j3RjcOJD]g+5uo7WCKK!NjFx*ALjMStx9pg?UJyyA[+!u0/@nD:2mz9.ltinb?gNC2d!d8@bFwrDSUb<=:@HtiuIP/!(EYoAZ}z?pF&E*5Jpt(n$-2?eGTNEtBOxE%3XmPK6+px!P90M<V<Sa$s+QS^eO!O4?ReLQC=P<*l^-$-%i94k+MbcRoNY[PusiIw7x6FzX-49RBheh!lt&k:(z:]Gz[V]28ANa)^8Ks^!dM!La+Tf**H6WHP.SSWFHtqFccK32-PK13ex-hDN>re#gnt8/fJuBdO)s?c[ih]w(fX/Mtg?]F/Ybpev>jbhP@UgkZhGJ?nZjXFmjYk3]1(eh+G[iglUWO:p3wV6wifOaPMG(B]t6[w2=ttU$s!?gCBiZ7rk3k[HFagDP<Eahr3vg(6xkb2dn/B-=@?*Lt1pN<Ee1}XnYlyHdKe+}en>7H%*ghQy?4@{(dkc85^nQXo5g>S]iz6=3<KD57tpSdn0T]Lv/.-#5yOygxJ{Wmi)mYK$VdT{6.H0pLlDa1j)Xy&oY3H5}C@8%(VRL.=rXFCHtrJw8?#W!hzy&qF3L)XWB7h@!e&YF)iWkAg=JScfcw?#.OuR8iEQ8p56WyMhp464R+p9-%]x+NxYC}%:QRIsTj=qzW>dHi>7PDIYq%Tu)z?o+1t/!JqAU-EB.oVcYG!7p7*{V?su??g%7H@24aOPzhdN=ROW}0LWL:1MneZmad9v{$4dtJv2+)p{&K3E(Je7dzye2RsbBXaXeSKjnt@hprhXp0*uQ]yt)SG{QXi%yPQ1DsoFxIu1gf+cGV-TrXv&M2{3:maBuHhhnEm*a/G1Dz7RBO1=cIB#]RmBoJ?3PV]bwVjpJXKK-n*U=kePyaR.I){{[Gy!)}Lv)6$WF$8c?^@#zTJ<{RMe+PIjRHA^H-M%}yXh2l5QW}?S%u&CSnZJx]g+3y3vu=RExf>GH0c@=I{KPzvY(X@rHS&:vHXB3IeH#kb*{xJo%[2)xE%^$)vyg80Z[0)}i]Z=3x8AWDoLDSRW-sGlSQqIhnv>@VW1gU+%/i}QFk<?9)L6@Gd8>/wbv^HXQ6ZLxo5s0>Rb&0icR{q(n8MhNwWm.@71)AuTffFPUTh38jU^/*/1z8JzhnRJzibtn>J-VLg0o(1EbA4KMriSA8f6[1Wst9ay*OqFQtLb+KEGPbOlg%2jr}scW$]tx8qd3Nc:6>+Ucz3gi}tQw84$?8B+TZ2.JxLr?u^/P!<[%C^CJo]jC5By+>I@LnK}kM9>S{yVd%SNkIniM%WQ$[EaYw(}uY*()}A!/Jl:]($+$Ny-YUos.{n-O1mC?(%aYPT6)%w]}Pjb)w1J9z![aUz#n+=ZUF?e)xk<7T[AfPJRa?x6gj(GcwoOWsUNeD2SR+8a&kFPGG7^EeY.D><#u)abDz0[{tF0PM(fuRTD?]bfMgL%7gK.TMn)f8>8)SoT.5]ubw9KPM&E?kf}2dQopS%tz&I7CVLuZ77&8l<<jFQFoeb))w(xsPJ]}#2ctPs[c1gR1M{ch}w.zK1VOu?Hv^qd9}YOP/VI3^p1(SAub#jpYhu!91?!>V-@P9X3*S%+Q?f%61q!Ja*UJ]mGU<Q!/K-!d.?bunq)Y<t//f9jfD%H7mG1tJoyWaKT0^iQEz}w<cTeK=Ls5(-azFO84X@VdI!e+G*Urb^.!)kj:b5@:f:KMzc5ZxQ/oTL!dP!S}[tw!N%XyKMUU)%Y!-YcI>H8>8+SAZU=E66kIv>$L5VW]MJyJkxg[&(fSJUFVj>st.]zou@LvlcWJiR]7T[FK[+PyR64L<8w0ziyVPbE]{FX!Xv.Tl<b.)c77n-NMqE].4}7nBZB3?Lx.R89g6hmQ?az7.C[c2sHvIkW@B&YeEf98=A>BrJ=>i/9p0q0RLe%}M5[?F+D}M*5R0)YaD2VkDaMh[dhVzQqMqL/N.4ab.^ltAr+9aC<%v[FD<o14x$E^n9T7ES@LqQ9[RrH(J+@xE287S@aF&fSKqNo-DJM)d}o*Z8]}!sgjh)7L<@s>KSy)FeJo#iE7kfiNh9e4Oed!=4z2Cr:Lr]*n5?/7-<5nhAF^}ShHb2ZFPxF>oU[idzp5EIem/JIWIH1>Oh-S>rzxf%.-a)Tb&ppR@3h)@:3@iJF^mD:ZCDCOcc1LaW:.Lih)Of*)kI[>}xKOHuI#.DDZ.7Zw{@uG]!qiRU79HsV+CKqq*<n6XFbu:jg)#Vn!erx8XBPiP&zNi2[HJgs&u3Nk:YH-vxsYIk71PQK%vKO{sm720]Dy7q0KK*F*+]>rKqODejEqLy<l!z{-&?#S2kUNb-L(XF$M#0MkV3^JILmgy9QCJvU=n0fa[h*ol+6DO}85Z7sEwVmHC[85gwdsC?{$vGLbEW0bUbN[63hwZ<1qWmW&PQlpq!AlW$!7w<Pg3N(BmrVVACIM/./$5*TrUIIX=k/<-8lxU!bD-hc]eWK:8DeJZ]6OEPpXOy:HI!jbC7n8FiV.]0j98DMY5^$a1?k&)QrIsI5$]orE%UU^$H0Gx*0gcyIXHBQU^tF}Q^=z{&X+H[.DkN8+#Q{2=l/m1vnv3I#Z!QZh&yf$zm5>Ya9ltnuiUL$0=Vrn]/bx$g<PLf*#Jr42JEhe&BWoHr.Qk@y1&CpA=ZJ:G-igEr4V[D6ya69mr!Grl-Zu3[@IfOZl](n?R&NM=Pq@eELF]Dr}4+<)RcUrV$VNaqaC(HqgnRrCj(<Sy#MN(+U6@S?4EV+9kxo=0L<3FQsmvVJ893ib1dDlqE]BIlJB9FWKCO)GSs).Rgng}F3CgYpbIbZ${pL8?EwvHUGx4^.jEexaJgyJat[th7(>1Kt+LmntjNAeEB3Ff.dDH5]1x62wlFLy!rrkai9COl9iF/N?j&FB^sy8xyNI7xXiO5yh)Kla+Y9%lyr?#T:%Nu=l3)4?ZnH6^$yj@yV^45F8D.@z?.^ud=4qlq$x-t]q1K1fkr[qSJxB+(c&ts*WB&6on0TO=fhASq>87^/Kf<#y3QiL(D.>4Fv@]#)[C66K2^b:OpP6iT>X:msvxf6:mM4X*>2tQ<uO)LzgtHoTm)}NnXp..UB=gH]TTiJuDRNvSpzr*}#ajVBV%r>g+rYMhNfw*<RLqZt@sCc8kQj7tfowRED[}].f3&V<2QMP77<Ju*SBeONFY</k-9]sF0}BPVUv<b%P(?TTl.cr]EO&r3C#bqA>PrR}PEiLAv3SYc8Mri?Tx^(@Q*4NEorX}oQCFU+{bd8u.[CQx-j7X-e3U[RF3wiBGPJRwxwjS*{=^EPg/yDZ2MDcAwV+UzVLSKr-ri9A-C7bDuQ@{U]g>Vi%nK/7AVR]4srVyV[7msQ/BDm2).gB(l$yk=YdR?c!C!Z#U^*ae.R9-nq<ajZ%p6%MbB&2HR3Kr-(50IpkVy%>m7]=[kFzf#QJ.XmPA^VrVeP5lVqZ-nbPIc7one%QMv2)ZBK=x6gp3Cp90b*@d.kxK9dnY?Xm*OEy@*fB9aKEBAQqOtaNJd(shL)QFgQ{etSO2bFtE+lpSY&n.VHWp:EdxtK]A2RxfQx^ROSv4CW}/S0sZMYWZq/YZ6{Ytds?7s)UL}ZW-mJ*GUWng6MX+6$MVWKYd&GBb:}Nxwm?xE35!IH]]p>pH$Nnpf=t:lFRyrn[*osZqoh{pJDA#uHm?x.[{d9!+^^PVg[U5CmeT=mjm(!34o>FSV(0rA2)iC0I=!<%N=tF]X3xXHy(zXrFW9=(W@VCgx@vc#]YTHwzL<:)@OF$p<Qi6s78wYFkY&%D(E:VnjYJfv&eK.iZIFj>tvV<?h5=u#7CA}FgUuasz8kMQC-5UAiAshCZs.{O$d}n0{(6v:L-4Yv.BPsc*myBAPhN]FU)fOD[CU)}+pxDLWOj%RDc=H!HP)ajFH!%w$nc8ggM*shj$DnzFJ9Kur^8#LVq^ps$HW]pBQf^i&%/g34ODfY6IoDBzzY9dug=o8wNMRPnU8ynp0=/y]Wlw(GL=L&Ug3albIt(^N]A2E#%qLQYW7Io$#-6c=e?p)8{?HfOw}RwOybLNeOgKh^k9=mI1{3o+yXW#i3MRk/m>u&SoWBX:J3v?2*7HzQ&]{o0gdk9uTebXH}u.fb<!<0^Cbr[AcebW}0u.6ub{7Z-OY8))Js70gSFYlA$%bQaPqcmJlmA5o@(BmjJrk1U$}OB6+RC-v9:#P1Fj&k1F?SAmt:%${AGY*(s>=x@^tYA+fnR*Qf*Fj+IAM5ybGJv+bT#IP&qj<k*M-*3d6eu!<DkkSrzv[lffoL1W4REk&Tv!Ladf=e=5L8kN>o}U*lRMw/Yh.[6RnQ:/ZgoN^-z)lSVIjgt!M13N4aY=2YYNXIu-Jv8Jh/[(&<.yjjug*<7hW87!E*>48XFC8T=bj(m38lUEK9VmB(Gt}Th^LJzw.dCB.&RaiRmGq1F7K[hVl[tyeJ.8lNvG12fMpz<Yp<pe*#5{^o[l>uxY:>m8V1$r-ZBLe#.hlzF7JZ3J4oG<x+4??d4@3*BwlWr9n)HMLVmGc-ltwGQ6f4VV%D]SId(:Y1bn0H][7sm.eg}Rc2k)[=Xz?iM3jpRIr!:Wxy6MBA>u.L%X(oAo:w!r/lc*](DT-Fj&bl8ovK6Y<z1HVFW>%R?U:Ujg()Oox11$(d:vpV@m$qx^]^$CtkBYH=#L2zUNh5QWR7*(BjD[lzbW)M*f}{mTW49JvB&=FTOB4y7xOiWoJx9mJq(Hwv81./+RfPDUq?=L7}Iu7<PO7XhM2QU.McGsw/320Yp-A!RGpM(^eIVR{N4@EoH{i-)GNW(hfW%aKM.sdYkKj^PKK?i{3C$E&(uCpskZvJd@AZg<?J.&FelVkGEKmwgKhdy.?yZ5@7<=zZi@+&i53m:5N6ueo?jh-u1&>+s[MFQ[b$chGIiy5&/]}LUEG88NqK4fKD(0R<!}F@MHT.cm!4656NCl5=PI4ZsN}fF]rCV{ySa^zZkx!SAVN[JX)&)r[RC+0vY@A!#tb11tqoP)&x?<sPb?:5Z/$I+SW3dB.0p9+7J=!^hDHY([-rX&F-:G?aF)Np@fKDcoRJXd.St:N3F*B<Khchjg?6Us42z1}9gP12{-ax?3iQZnTAlImdGq^27K[z&k+FIfeVR/XTL&ea@*)rsN%(Qn&ps:o2LiAmBIp@@GQXk?UyeV7At7Ie!>CSt7?CiG{/0Wv*uOvVj%n=&ulf2Ch0s*H}c>1fv*ITZex/jSB1Iz2W-2ub{J7L[hMKFG[{VT3-Pb2a7sw9-y8vJ]<TLCF{<FUeC9TQ}WbX(SWpsDxRgMwA6Q}[od}}$!^D%>u]h{{pqOY=)YXx<C8g@IE^S0cLXNjok?/5jAGO%s+1j(Uau]QDBUY8cIv2CZrXi/R<.J!1b?^TIurm6wT5IPJV[1%.vwB/&vxs=pdw%aPf:C6^}KDSv:mMjgHyCuT/BTB#O&>=ZmWFze5<mDZYH+Waqx3ub9dV<qLW?G*FJ:W9/jQ])m{?kW()<lI.c!M<BTi&f>jj7e(bofcLrGCw5L3[H4</4:^U{qTIeFMFLSNFI)aYa%Unpi)c8&koh)ATWYfNaE?CUK9or!KKB/kMjWhYm^^3r(@[cShZIkdmBf4}-nINQ)d1+]1@T*qJU/e/4F9y$#cRYQ?QQipZ8F3bpRmVA5:dx)S1iSJ[IGn.{]xQGvCDJ%+cmE!mgGw{n7wU^$<N9@)cP+T32.B]K&m}l.{vgY4LY38qfl)$kAZh:igqg7]Ji3oDxuUbHReV%Y%?4/oRW>%yIUY8=&s[%%{llrcpL.QVt0:$G}12T^Jb}jc!x][WJk3!9Ce2Nv-le?AGe[WQw&eZZ}izLfZQ)Y:oj!vIsDYw=okFQwU5NW7pFIJ?SQ>=}nkH=gw=P=JZ-GMMRUe3Xv3nZ$3Y2bi%(?Jt4%iD(3y1b^D82$$6((.Jgrd2mnHEa7Cp}k?Jp>BT99/PvlDmj}emg+WLn4&m(2Y!Do27MuuzBTwrR%#sL+&(GSb3e>xiXd[wQYf9bFVk.y})K2SKe:..Yb:.rK>G}u6vz7gyaOx>CRiflSGBn>RSAKyO/yOQGC<B!sZWNFa:xJMV:s4gQ7FY%2?P(DRC1JH{kyfm&bRJXidZ+nq+8zQ7ta[$+JXq1c0unbdn3rQWYw{9e7UZ/W/uaag>H2?Dj$]P=LQaxcR^+Qbb0xaV+m@fd=%c(cHy]mmMsAI]}O<t8kOc+kj}J9PRCyl1NYNXrNzd(II@l]VA)C*ir8*F-/^AIX%uTe&c5#:dIihs0zN^]vAJ(7lA4/e*lWfhKrx9P?W)-c(i%>}7Nh*bG4oLhW$/aPgj}f#FI1>>y%kqi.@xZiP$OtjXqsy{AU@MY+ViVD.^B0BEpFb.xMb>MN-i358YP)>x^-gNHzH9pq)cHjp{cHXBB+Tn9-QbcCbX/MFt6rlK)n&u7XY2Fnv&hM3my<KswAR0^6F?!C/&1Wttvr7I8:VD<Gm]xHQa}J3W+KR+dDhRzz!N&Tf=p}Suf>zwEk)6on7eb&:24.5+w7MOzio%P5&u]9tND@0/P&d-?<Qk(VHjAQA8#9]?NrRS!mOvSjjq0Xs!fZ?H>v2m?9DG0aOFo?8^YRtp1eAqqur32GEAZiBmi+nvF2zXfd/)}&bbR]@ZG+toicj6o<U6qOx/B0{pKj!taaIydcIKj]4v5muzmbWyTnI&%lUL9Y^wF.2w.Sio42#il&M[J>!?rB%5qUY0Euu+hx/<hqq53t9.Jup[fS!y>mAoM0:>=)6wDZwP8XQxMT?otIL6s!}]NP-Bxeq2ZuP}2:4mX]<1H4vtQXosE/]J*O:F5C0VaBy{:k!n{h*mdHd&&U-(v1pzjDE4S3v6XDR&6{nMZHS3e+#*f(R!ngCMJ8w0g[ryT{k]{3aVgG$FT]Li{yiIVfQ8W({qs3&ne8F}3XE[rdL{feO>?ILRSP)}8-t(bmnNEPOn.3dH1HIAy:YDuq7y]f-P)(+rc^.7.)OH)HV3pw2<4J{2vJB@ogCsHohuiP7SHosInx}}vD}H-mN]?^@OMLh6d//w3eftfpxn-A]1UkFZ.ozcf.*2yZsH4:Rpaf/FH-XnLHH6W]:874:?[%W(ZOnj!cW].Ss[D1#D9].)y4VjtqrS9J:[.LeZTUToR]*-?r14rYj:noB0!IO[<Hn:]vYor.=(Dz<@BHoJWiV/ebuWpyneTCk}jjUB$0g-A^7Us9t[551E&EfLIw}v0w{el)%A![5V[D5/)DfjUlGw<PLD7ZH$13L3g3!aXt6uA%&[s*(1[SWvHfozECuR%OnJUqC[-V!-RgcnqST)aT6&xuu]Dn^-WyG5HZ/8eSnwtMH*kx+sk-03$E(BlyGa0G2F?R:LP>OQe7MSgi=g^[]DPn3gmUu]gtT?]{&vae4^8)qL?h?!#3{f#hhOMlxg5&*W5uvO(@[8ctYEOQ{:*y$]4M[(p)PXeu7uvN9RO>oZ<O^}/{N-APw+Cz[F4C?w:zZK^{r=u)6Eof*yOusVE0MDIBn+(JcCRqA(MPN3BLdz8pZ(poir7pywBDNAPyE@u<f4Z/$/:qUGsJ?14}u{2nI0^ZyrxhC[@020+L#MUxs5UfBh12bl!V$CyW#@OixdHh-YOCYqndE{a*w.QRgb=&fb&$NKJAAHh}..Wal4g?D=M.bQgn{eMS}N7PjvIxhPBV$?}A+qk2vogn7H0k)z!bTRAL$FY^%7(:DAURdBpiuHn$pjV=?VQCe(eHvW)AovV<SEJDHArp]!n+#77:?a4=L]mXJYV0OBeKi=a}Qa4I7@OA3/W):ctolWRgQdzZjv{[r6)q7aUjS[o?Ai>nOu@u<JsM:^[bxiFj@Me.hNiQc(/DZ31QKDidEBO$!9M0Jjd1Cb/0n1PrtEo4b}mPZknLEDkbrPCsM]Hh*Lh!zx6sU3{v4E3VC$.K#84J>/iW.<UDfM!G-Sm31L<EUr0h^qU*e?O:gF)I>4pZhHVssVh<CwAc*:wURE0[R&h@m8IdmU.^3wO[GK6xEG0Rd2zRZ8QX5Xm8Ns.4Gzb}M)B(CfH[/slW:/C}t?2<fBPU>-F+oIY5gK1wI&g$(bND=IrSu1d3m79>$0N3bXA!fb*@qg5EW093EJ/x}2{/2Nz+pS-(-A4@x^A<Koy-+-4+LEFi!&i8IRr6yiRru&i$zVz@S.Ip3/+oEIn{3lhTI-F-1oZf2N0]iBm+9&8n{ZTfEATXd&(1a]B1a32s+>TkP+NH6L6yYnvSKynFeJzyl4JKcJ(%{uZjQr)2U3?4@Orxe+w[nVSZdLSlxc<JsfML^jt*Ew>yOha#8^Ist4$IWbr<a9o:<jcJj*&+$nddHB{6:jXiT<GeiIs7B%btECi}w!i$^AGIqzqsj1L=AN8kRy*L@IEYriB#?mAcx+W<hDuxAGicn<k1Uv7Tls/=sFu-P*(qqHT3ebxqX.i&.wxbe?TVS]GC0ba<5buld+7F8bkNudc.2!ECsC93pQwC0EZ}(:1LsQHl2aCjPLoa0}BL]K<#2DoDRV@K78PN>9a^7Go%xmn+XI/Vgog*s9}^[2jkz{5i]cUjVC3$!(o[5Aj-VZ:chE)vh4a)q?SOH9-3r0qlZGO$t(5rAS$(G)3.4doC8<HFzT2lcBI8%rG.[M+]5p$j!5PAZ=5!A)KbEe=u3aR<Si%hHYq]U%<.B7D(D7w)l:JEhDB95=FL.Ymh9^)w2D?YmkU+}&Q#TXThxv<oOP.Vn=r2itWYCnf:4d&VY[9=9.={nP8dcTlw(:($7n8fW/gcaAwaMb1mo8/[n-u<Ai.eIPw5&pKjA/G=*98?&9hh2eo(@@5Kz%FkaG@l1]Pp+%RPIDvnLSvQ632zJn7p+ZAO>{.=%^c3BS.mBTnO=-ekTjW){LwkA[[-coWWN*)inJbfjFA(lU%fod^.(FdQyFz4Dr$R=+O^K:A%we5-ne<HK^%/x@ZQQN5iaZZ1y:e){VDvwhsS[MWQEw?9M[(hInE?Oa$daV$bCT7N/{jcrje]0:7FqVssN=??Tj.5gTBL?&l^!P+En9GPOH$mtyTAW.IPTI>g#<lT?xb)8[(JjT4mZe6Ilk]#9Z(7:R{00y^KXHyOkhs<S1oi.Vz(Ab@Kh1qiP0IZMBJ=ew27Qo8WlGUn-]NX9IGW%gHqe2R+<2%4184MIfpn4ln/@*br$ZG$7*bH)+[%m0}i!Q6%EGNdcoJwf<{?E?*7RPyxmb]b!s(0?*xCZFUu>^}Wi&ZV:dCkr8zk/pMv]Qp^L:h1Um-OTKlxkcTNdR5Y2ZnGM&HT7+vcYKMKa}hse[E&C&Aaigbyne=O0CD7ExL6-y/QXM&EXY^gmRW+)8<-!]9!4klG61!Iuuw2m:/MZ9z50q-p#jw[+H>=SASucThx$!G6v)]7>N-8dr/0E4>oS>u.vf.Hb<k]iR^YGEkgc9GlR?[DZ}!QwS}TuTpLbq*=LAc!^t5mLlQxtv=s!x6y[Z./yXMi(7-fLC/066zP<NFIvGs@684b7xVnaLdc%09V^Y-^mtz%<n?=I8<*GE->vt.9nbEPM)eM@S=OURp>A>8cW:q?s:?:q#EHLhjk{-}N-be)Nwz<{q/Z?F1g{(ZYtAhL1cZt$&?Tj):Vln<*2pqZnRx*B<:5Wk4]qqv*[NsqJGlai*0<E$>Mz6$M5EL-B}z?.mcRzeES=/^?la2q2Q:v@>Qq>+$g/{p.e>O@5?:<)D4Egn!nawoZDqs#$BdPIqV{kH/itIiz(xd/D&>>vj#c#X)zUw!terD{!(dxj+NbxxycSasqMCxfRke[G%)Tjg+p+U&RScqvrPh}C-El-+8lJE(w^Ep<>.Tg8U}Uf{wXj693OX#WavfdWp2&lu<^Di&S-@@T<{sx&2LMQl6/Ou7wm6%uLLlPsMEn881An/uKr-2mjnfa@)j2^IZ#k*v1EM]w1q@>ij4<*yRB[Pik/S>KXnDgP92:YqU2])vXFE8OOZCRwauTg{<Wi%*zuMD/NuwG>mN(+oRb3%/i?JXV{3pq^7#4pwSuU5.0j+NFRQEt2qi-c>v%?C.0]IvigfMODd76ooydguh}S=hieGrR%qg{F+.wWI8m}nn/:j*O.#PR:r$A8MF<<(i7{rSj5pT1$rF#k<kJ!uxRtX6w2cf7E>RFviR<>7xjw}r/t(PodD$?N=bY{D)DBO3k&:xBaGPRMB#ibxhXqJa&u/RPvXuiGW-aISip#U-cG43i-(%UQDO^m]+W3kkpkVLDsD%TPUAl3gW(F=}KI42w^B1}vhM<nM[V8RP(@LM!:SmkHr3OrZmA*z4xLq5whT0kTd+xKHr2w{H>-8XhXDNX^/2}-%e//.^Eq2lCa$V(:x.h34SS@AfT}QQpbAyajigb:.@DPd[6=TU{MfxvYNd=R5ei}m4C!ho?:wIjCAu53?.jVf^-B]paueQJFq++GH>:y1xRKFWAtTgQX8E{rhlK/YsI[dG8GiJo}AD=HXqCwqznw9t7xkuN2xdSJ&DILY?[$@R%b>@+kzx:l68Im$z*IkH}tM(L/!.JkPl$m?NoO1wxoHO*QEiV&{N=-j+JCoHjX%a:jixu0J/qYC[@ic#*vxotQT/Y-wA-ENJoO!E+4)]4gAr!u<RX{NkWN?Iibjd/P/eWOYW(5ueZFz5CA!CXxjQx6w{B5igq9GuRE})3?RdiS}pjl!{iI80EU1%QE::.c%ll(=+>>Wfhd[:omTqbk*3sd:YFq{EmXiwwVGVxUS$-ECAV?$Nv:zA#JhK#{]Q#Ol}V$N>YYX[>ZCcb8C<D(#L#W6%]P**}kum<:jnWX/TEGRQ[}@YEKHL:>vBsie1f!{I{7yZ/q9C2?fNh{2L6Pe>f7d0$WI%YmeADe=/Pd2%rXGpTT^JjpRPhR4r&uB30}cE]yviMIF*5OEu8A#2o<JCEQ7(<g)yY=Tqp4{.f.Fu:K^cFKFR&oPJJPXHZVc(nJDsN$)83sd}jwaixFPO2@TSm-Z<<etE@PgAH4DexRe<dJQlI1}2J96uY=C)Iqqao$6R%==JweEP]CezGY5l7jHF7FRu185oMV7hJZsMd#J[mRCO9-Z5Yc]3tInnDG=J{@w@2CU8bK-6D]V6*dVj?QXkta>}62PT=3(8EKlpY8PeqDz:hEcyQ.y<0GMv/]a<mHkHkKdnUAYJ!g3$jKPLR4o8e}/^pVA1IM[F8&GL3NY?-$>]mVtr>ELW$8uIZWYNq)TWi!fk*8s}L]9C/-y{1fE2]!Cc]Xpca22C<g<pRmWGH7v$A)A2ytce4zao?K#eu(a}Ov@CbPQW9VgfHofbQmhoN-IkVY1BtMLpju<7sx(.%i@FkjDZE(?t9%H^EillD>DpTMIZwn%95b8O4+QUY{oy<L:s&4qCn$h{kA)OSgO{/[p]6jwQqHO=7/>3SO}6wb#nmlR.pf%B}%9KPrdi}[:%b]oi[6VXTL[V*YQ}854[]XXFv6m.OEAQ:O6hr5E+#kn{>zBBx.-kbBO[J4F0F-V]ho{6esgk8WS<o&]&#DrGiMjBLQp]a8Jlr.3M488s-D(>Tsgk8:7fEXpUOo@TlzPjU3n@9^jdrA{tc$^n^vtByyZOFIP@SBi)463y6Y39{F?1zQtOGzo4q-s.N-WdVQzT>Bb$zTXPPu&eXffyTcqsFjNs??XTJSe>(5!I8oUJielyN=u.W&{YUE(n-Hf4VB?KQm7Q)/[1suk^89M!KRK$A(gx@$SK5E(zse#3:ni7C=em1@5S6azs#IZS?]^X:/wNoj=9>0IKw^=%I0VAsZlX/+1cE%jh8{PG>CG:O#e:Ii*^&Oa+o7y]Yz)W{^Vp=H}8+hdW/0G5sMR$}KttDF3ed[PMF!Y#:F{wCwFBw)S=E+u/eeFcw:>YpVjkx]srabh]ktsty-P*.@UPTtB%Y<3>XHqzi3s5t>KqBdd6ovoiJ34UZTjRJC-gxkbOO=}Pz&(Xp?[]PlloWtsrP5rim)68P2ubf$wXDa5a<hzjfL?:dvZ<B&WK9p[90Y{6d4=h&*]SlT/c)(425{hfBAu8XZK*6z=n+^lTT6*5eZ]6Kb+7jnWJWkG{D^MN<wp7j(uSCYK=Ts*.MPDTm!:@SW!Vj2?(Ez}p!Vgs{+kCa:TnHRR[H1&iZ3h/+Zp/E.%jGxY.YD+Ol1Y6?5iWw?:SU0x4{BS2b)U6P/d@VMfJ@#.R64Vs[f72:OVq^N0G*]X:DDET)8?LOh{kM]EJ#JUjT0J<h+v7yT6Z=l3^18Qe[t^3t>)]ATQB2?/Uf5N[rnLN7Oj]SAx$8G7tGQ.20SJB6-p7rhtD}7M++tcj=sU5uT0xD&S>ylenyf58-GW-hG*{a!{av/lGvgEhZ#ha.j3uqMbFUkzT.*ymO5*N:-n6Dy)=WiL5u1Yh9lO)V(G*ABtJ<O)eoZ@9-h-ku*rbIgStwmih2$RyiyX@L4b0M-&-mzq!{PUsj:HX9C:ikyhHsF)npHBf12qnvm>Sl*0lEPKa.s8!>8-Jak}}9}J3Z.yhI#%A.@[h)<4.V*qWAeMS&X%c8ki(&$98ayYauCk=[[&byKseE&RX3LS}*DtfUu43wb*:!?mXrT.*f4ZX[z<@xtztI}%D1}YQbE.0.9L@w%.Y/i{c<q?Gc.NAbK8qmRA3xyHrA0R[+K0EoE#Fdhg^g=vjU^k1({G*dJrE}%iiq/W*{9RJi#.7DF6AdGv]tc4w3yB=@/941?potja0NdOylB$WDh?gZp7>oP+j-#J(]Eh>4Y7%$&}s3HIiJxR+Q[6!Q?X1pnAO{0pZTDcSI(C3nDv%@.IET?nyS$8gHwMIE*&z?b/vtqa67oR)?D)?f[95lJtn8*o]V*(DrkS/#ct3k}e=cZ!6=qywg?bf}9ghuQh((Cv3B:9+h])A46e7@ENuC-&O<s!Q0wcZ^ZENCk6=K&9Yx@>]NIM7Zx6pX)aqeI@BE@1:wUO1M<p^7-#oDD)U)1pXF}M!@UBWc%r4Kt&-0h!f?=FRlfbe#oN}&iES2FInpJ4-dKv&.Gp]o!CT<hS(pEibrQeQjf!wYCXzI2Ofs6k$[5[PTJ-{@w=W>w-ds2vADz-w=&yaSzO?S>ox+6Y.yzy/mQ=>9vi<VF8%2A&:J#NkuO^2h@N*f@BKnv$N!Fl=?x^Vn]rZJXJ[+Y3hgg?pt(/htSnF/HbA0bL(-1:2EN3E0{yX>*s(If4PhGAOC-T>RpTc9quKta0hxbs<2rXWEesDcTMcbf>$1([%O#%F!Aq*t1a-]ay%eW3Y8DD5p8f9VkN0%eK}Ky9X6Ygi/vm4zO[0KA=Iua&1WUnIyo{41/lhUb{:qB:IPAX6kgI$Ii+aFs%?jiT=Q*$Q{I9[d%i0V(8+FvELaq[5=xF%o#cGMX{/%x.8Az#=?y=S(I!gqGMFJlO2f)mv&O<Ec<h:hvOj{UXb=o1A{=MG@l<XIiMHDejY<OMT{.H0uzYcRQmofkSt7<=>dmcyrRKferBd<6y@ws3pbz)pA=96kI]xc$d32s&Gf]ML:pBxx:G<lWlL[RO7Q>wxki4xODcrIwHmcb5TK(=Qso#/AB#UZiaQbjlx#<R?l3yN8*DYERV4#lb]$g/gPMks3XlK=idz%6vVZbHm6q^%XD^zHq7Tz^vwbke*F7a:Q[JtocU#(*4y^y6EEgkVp+2LX[^V@zW2X[HG1otISWiOq4vArN#U..n/TeXy[CXR$YD2]l+bgyP2@7Yn#ow1.dD2y3EJeREhJ-*z6RSEebDRns+)15+N4@*e=y(cHfQFJu8izR1e@tFqcZg9H-[=.V-k*TQsq54?u^YAsC+}{20>bM@^!k4IJ5EKRhs/bg9P-7f/t)fLQ-Brb%EQC9y::P)EDO6b1S$z/.e^fXI)fA0}AH-Jlj#u0SzGJypt.fzkc[L3AOTuNRq=^i7yh/Yj!&P:]=/JZ)K>wSax&^{dV5im@63ObHY5/rNN2mSVFj3%ruc!0vAj7NBG(}]S[Ez=QF33S/T<DH9{aL+@-aOtCRr+X]7/0#fr&YMS]}?ZRX9G:^S#wFE}-q>U.F{ZrlNXMC:%UujHukbLIByZQecx<Y-kzOQ3r{1?7.zBow]Y538w2[FB!N=A6<jNDGDL?O5r$wGYUI)9u/ra0=T=f5M$LC/CZ8g/55O)N]T>P0<-/QK1W4d2hx4OBOwqilH}W52JiLbt:mrSt/Dm*2}zk&c+UZ$k{GO*!/Nue2N:srA):?K.A3*j:(Ez+wNZ@/cLhHdy<F7}Y0(I[OW//h}+EJ5KMF*$eO.FOh@-%h3=^f&ZE9MX8f)f.+M%{X+*DS4wI2wYy+Io$t8Is-TtJpe+z.XtD<5RaC7SF9EW%Xad@>PlD.r7V&d/s}*3JZZJatxsmRZeSG3S(e:w!UwyQh?c[g7@j(Bi=l*lp)B@hX3VvS[2@1({Y1NXu)t3Q9!K#2rkg^)(!p-rA6rB(/ppQ=/[tc[z!9<=l8]L7jTtMyW%5sGedQn13lP-n/]Z.pYXinBSY*pOaZ:+)wwZMO7a7/zyPBu^jUEB*U.&a&x9M])h*Wu{JJC):6R1>D*#LHrIg2vOgmus2?$Y&b?iVFPb<zsQ3d417mPzfPgU{!G>L=-)kN%75Zu}4f1Y8VWz5p2icE-JQ./Oxc7r.hvP>mDIK4r-zP+mXmFUAKOX>{Rxb&zDAaNX3mdV+u@1W!On#fgwR5UR&^Dbx/%mQpYE=8oc!r/sAQZYYuWa>eN@m--iMf>ZKwQ)s1tx-cNT=-gez[<GGZhk<neVuurRFo07OL3IwW@elK*1ce)ZU6yMz=7A3z[AWG6yey$}/Vq%Mvwe4pvUR9Y%v$]Kehj}m:2>yl](A7uPO7z(+nG#RR/}QCv%2VZE#{32n&$0Dn{Auv/AK44c8]5efkvCc:o*pFKIT67j3s)S8)w7z)PC?FtIIgro&Z=>]Y1B)uTNg/@-wXse@&GezvPjSNUu[plN=.GLc[xY0ERZfYEMMAECFqz[){bO0EL!eufp01IazE8qPDi].X9(ef^)r5[YK%^8Bq&HP!C+/r8]<XV$VEfIL?Owp$7P*i)!C%m0{!sFQN2e1+dwJ*4CfL)Tvbo*1eb3q[w*>GQ%LOJzrgo+o.s}l$BXd*Ur6Yz=L/GvtuEby4Qb7ZAV)v$L<cuj1-@sZLB6VMjPo3wKzf3jKgkkcmseO5%{%to!iNbb-P=!1/.P}0<.Ws{0gs5Ukt-6Hbq?&H.N3+Rn!x-7+Vc@MSFbM0r6*nPqMZKk9^Jr)ZB%BGLCX-K>?lX#kh.C>P)zCXca1ZUX!C{rxYvHsTzq@8Ju-Ot*<l5qr4C@NEcvUf@PR/$GK28Ot7sx.OZOSB]K>96nugsM!Td0Y{xgQw(JsJO(w#2F[PteNbV<3GHxBv^HFNED]sYq/D&v::/ZZUEr@7E%)i983lSQQxOYd.va(tAjz3(ZCr/8eO@}IpT7XN[99If/]e5[VWB$aVx>FtgyP-KYd?f@iuL9Hf>*AM!fLJ(]gpzm]-2uDWXvgEF}!:$ee<w^V&KuDRk2/Ub}uy]tm{(d/D6-Eh1:?Er0@CGZo8^5i2d}5]j8psz8Z6HX#)De5YoWrFiU-I?@LkgUt[)&OWH7x^7TCMhxoo-dT@C(7(Z4v=Mkp(zu4-fuvB[ru:Lplz8%2aU5?^5RHc5C}+u(X+C{IZJ%*m@GYU9[91Rr#N]1uQQ41)G9[=5iz%Gutd2M.c4Gz)&bccZ%qp4^/cPVE%0pxYD[!(}w4XW4u=&q..R7>#XU#mNRsv01D[+0$ER2C*P{dS7u])jrhw<-4=iY/z+Gdpt6wqnyP@]e2RuM]Rs*AwA5=SW2g(:9iz&KcT>5=W3]K1c6f?/2An)Qndv^+KU}ul3#o(1sDGiplb/s$G?f1FHrNPq2OR{%7P0^Ks!4)>ol$U?ktiNWP%Is45RdLs?reOsF.Wxq.V9R<)7T!]44i=KtsS2mf+hj8c>8Ar@#PBQE(5ez=FyPO0BJKI1)g0>8y)Da)y:bIpst6UL8lUUmYyM]Om}:d.qeXnvuqx8s9XgTEG@RL*i=Po#1o6-91@A4%VU@i1AMF{FCV-QsGAhRk+k[h[%q/>Paj}q7q:3K.(J4B^qdmDMJL:6n[4O^IfV@{+w0NT.t!JOcH!5:C)!lvWF-)+WnOt{1kYLrQ4YO-L1pD-3SqoMWmkvOo316nPBpfd[>f@.H%@@$E%DH)cXF5zN{DpmM>bhey^AFPQV^i&79F=^8?ZZZ2ITA>f?13kuuu>jB*xf>2=:G.2fU{qcLzvF?lS4f}WUn}TQX5ZB^C=GqR<yo02%dh$EOam31SCtdh)saaalR1jUfrZizK0^G2<>BD..*oIfO^d^i*U0qM7@])wNxv$Ky*0:>(%9uf?Z1YfxZpid4]tyeQZRA5@B9moMyVjq@(<Qa<^z)u:]y#U*^b4n6J):[ZRTuJ/>*kK/)rJyBFYEEGo-K8o4.)f{=W<dha9-2-?tmFaAbbAFDMEG{)M6^->X6snCG7OH4^/H(6?vUs&Q5M2?UbBcjm6Zrm(#Xw>szBM}U-I^Z}Y#QtUA%ouQbRKG64sjpKhP:t/?w[R>S*KATom.B-j+VmdW[dN#^#0D&zJ)&)PZJ.#cd{lKXh9l&u@TEAE4o}-V4$fRd+canOgB%8{Lm7!ck+L8xk>m=TE8{XHO8EBx85}+7u>Rp+unPn@}ima9P&WgV6m1voZssee9Qp>g#luTIZm-kEs+DeMR1nS)J$9WHvkHe+e:}hXyZr4seAH{v.2cQZ[-r5cDEJ+cp5cNHgIi^:eQ:T9c1rN(kQSwx@L)<]>N6r]+J6eNb&{v!j9}Hk0ml!8(]cj90]I%dytRinw.26>s%<4/Bm7@PACcvWfAk(OG:bNE^ns^:Vh41VrZyPYZv@p]s#(%F(C<kVw478hMr9u5?CdI^}@lG7NRRSgVTt@xNaJYgT7^O[glU#6%clxbo.Ci#>B([Z}OqKSh0R+8ZyjqPf/m@22.H^-RzYAv.?Udy5-.B/J6oIuMQp:aU50>*BP=/GhKua5USN(ka4<lG{1I4Fa7ROK(XC3Proh[6z9Cm.Q#a+RlUZlR6$c!Qu3MZpY9LGvt$cxCqToDDo(VIG0}wa.iEnFh06a=b!Sg6y4[P-?f*y:^c&jFcsANmYe)Hk#mjSf5v(DQir>](qGYbCU*WWzEd%A!12ne*9D{k.sCR^mPH5oMvkCw#Ag!XMSf]KSskOYl1@{K]ty)/f7iQ?bln1qJXc1kmR9TNm]#oH{.#BcY}1FLKBm%CC0Zg<Oe02-IfsZt5nk9El0UNRAM-V(viH@Th)y.q-ee]x.{KBn/Xqwj2WhzrgHfL6SP5v:H(=fl/gi0>j9vkiiHPxtkds*!Q%JP=]UjdkySp<8/JyF/6A0QJS]@I*-k7kFb)Iyp1cHuzTJ=z7.wxEO7$prJtBvcYVQ%85KFs(FB9/fPAG7wUS9i9MsFk%p0lvkGMIFGuA<NbJel!/&V)FEG-qkR";
var map = new Uint8Array(128);
var C = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#";
for (var c = 0; c < 85; c++) map[C.charCodeAt(c)] = c;
var src = new Uint8Array(Z.length / 5 * 4);
for (var i = 0, o = 0; i < Z.length; i += 5, o += 4) {
  var v = (((map[Z.charCodeAt(i)] * 85 + map[Z.charCodeAt(i + 1)]) * 85 + map[Z.charCodeAt(i + 2)]) * 85 + map[Z.charCodeAt(i + 3)]) * 85 + map[Z.charCodeAt(i + 4)];
  src[o] = (v / 16777216) & 255; src[o + 1] = (v >>> 16) & 255; src[o + 2] = (v >>> 8) & 255; src[o + 3] = v & 255;
}
Z = null;
var out = new Uint8Array(40976);
tinf_uncompress(src.subarray(0, 22399), out);
src = null;

window.ROM_BUFFER = out.buffer;
window.ROM_DATA = out.buffer;
window.ROM_READY = Promise.resolve(out.buffer);
console.log('电梯大战 ROM 载入完毕，字节大小: ' + out.byteLength);
})();
