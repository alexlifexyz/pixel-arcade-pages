// assets/rom.js - 变形金刚 擎天柱之谜 离线自包含 ROM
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

var Z = "+!asd6H*ObE5:lVR!p4r<}-X<TaT1XYBs)e1E76YluZp(&I9%I{wbTMTrLkZp<m3@3w6arrZ?<a(KUHs<89=+F^+4Mf[V%.BRNg%ViC{os#H3@1m]:MgR1Tx?$62h{DN0Yj(6zw=z+>WOJp]TS?bUy<&R%p90I(r60N5AfH^Pd-!(%@R(6qlh>hsS5>Z8KP&/*]!ev#.6P6.YvVZ{:eja0x&IWPMkWDnWOR.-6(o26Za@oI}-RD5TO?D3qH6?BA]f{zFukLhS2XeK)]7^)RZEP)*3wCfuP?)0Esd@>Asw(/as11&s3DmP#jI$eIDXCyyw8Wagp.s8m?OJ8Gb(2+3Bp1%nzZr9Z46Jrw)^HmclRTJ=k@Bc2G*S}tICLDmFyV8D?hRU1!b(Qrwzr1zqia@d{G1HZ]}S88PJp:K@[vv2Y}6E(oH[wk=M)NDH{zZas!.?T5m8b+:^9EUb{eq=llkn{tce4]6MR!cFWbK4>L(:Hko>k:BF7#(u)d3>H<B}xPAui9}HtNGY[b3h>JCf(^C)5PUCtmEdFa%kgO43a^r1LT}CqI3(BxTL-{80IYfq[JC(rw32yqr+oY$-e?wQTh]sxU3R)&*Jh8LmZpjk<e-C7es]E}>[X6Uf@l<@l!i?q<jc^Sm+i69T>RdGo=(EMh2Ic^n[i-cbyt1wh<N{jp!6O$jhYnHiHRvW%8mbpOhSN].bhLxeaZ2J)r5dy{/oN8Pg@$b1HhNn>=BQsg@>!r!d}mjk.4id5zwqv<c&k#pwBckNRVaj<i&B3<Fib[r*YxwDA[1>lfP4&3V!q8?E/.%$sU?M&sR>2Uj9Q8)G>8{aKe$N5x[L!x52Fcohqiwq-NPlx<:Nf1pgMkNA{$s{$xokbhFIe9Q5bnoN4=mY*Fg&pkvGN5.0/EnCVw0<Rak/Pc3-oa?P&T@5USnZ/57iEOf8Z$$H%uCXET}ysq.p[I&HEY%53OcygmvYTvdstf(eNti57FI.!F8ttu{#@96+vWXDp0xzA(yvyWY)GX4LaM*SZ!Ui*uwUV!4p8Z&cR&g4]3s&]*KC}p(yg#So@[-GdxnFKHo(NB%n#mGY}?831n4(T}?Ewt*AR3uOI4#Y$A2891Y5In-mzDms*^w1Tn(S*>@4]O-sMZv6YnBVxZPVPcM7sm=79/7G7(MtR{XO5I9Hh1}HMR5U2MPZ@87jP?>s*IsT>UmrwKw./)A>mCh8qnJI8>.<[bQ@n+&y0[5nJ/nynpA}J{M&MsA2a]gE+Qok/=Miyd]CmOmL<h2A^DwG8>/=-<U*.gqAU0]8/SFbUW7fY^WVPC/B^lOn)K}S[uG!7o?!TTWZ4DLMN:E6B)y)}c8=6hBrcWaFTdj.F9vrh3JjNLKdP7[b%@1mKkWufOwlAgcgLs}Jw.!hi4pbQSNb(fqI1VzI/B%W%@w$2^7Q&7j.Ho]8+mrlLpDlBN^a954G5!rDPoimS:CxegyCE]IgS/YJ]hhw.(T[?A{GagWjsW@8DbeWl0M[N}ER7)S4ZZ!*69O6rFB/rNR/deJp}mO+FzAdM6E()eST+?E{@VB6P9u8CyoSTI&O5?z84R^2WRj00%BvB[F)l#Pgw3(}T:Y:Kmy[qCu2M8[}qGybayK(QDAZLW.INWjmJ!SFfb{[}=2#>Im8Xaq@vLOWxlYG*1>%e?BPBb/%dbbYmN4.iKSMo+aH!swP3@ZKTmnfASq(XUMnQOtXrG19la{oxH!B514MbBec!nt(Spnjun9mX@(U^[4T5DSXm/+]$eJZK*RXJiO[biiF$L[S4gKyP?R)66LC=yrnvrG81L5y)PV@I-0Nwt5puQcXxJ?a[oX.a)inoQpezZ$T1&UY?(zo-zs(!al}{P+XmpLCTaw^:.Iz]HB[I56tI>8Ixr9KAl=Lmvs^4^76{<!<j3-:f[m)n2}-ul-a-osk]PEi6%-v80i=Z!<mv$obHhFAAB-3UOV<4DX0xy9=@RnJ}QyCJH:-AiD%[Q6v&Fw/Nn{N]DDVNq=uDr6b??HYm{+*<GSc+S<y[yr-Bi1eN&u(13E)kEf*>rv#4zIS<uy]8=m5^1sZuV.]*X/V.B)qC1gkx=(?E5yA7n.WIu56*EsPq/!zY5mrx!pGpY6E&BM>jr[]P@JC7yfwu+4x+zLKPhIf@[crdB7R[GZAH#3K6mYqV[&O<d>WQKzQ*LuA?/Aa&>F?yCPs3bT4)4d%+{K<kzmhKs.>@(UVXQ$u^mF40HOefM=]ELr%wG+}:Hh7ojFKUh{)W)$Lm>J-EFEpgPfgISP2a^rbDRY[{b]IBBheo-s8qkvsBX[<4t!QcFHR0dJN-*B.u{$^mgPg<AtW{ji^P!Y20Xpd7JI3t)euT:lfGlFK4/x8Eu!Pzno!{$HZL<]$dK({@^jJ2o%3Tg(VFmb[+jWqws7s!*gC83cGj#=gWn<(&YM?46B{pVbv(F+mGa#$Jyd5V4@T:0>t[6H*twm$N)PeQ+&pR8-rof:UhJ->rcrpBL^4H!B+^kUAp#j&qVn*TJsGVG?h-BXs7<D+$Wkr:>vL6h0@lXpq548(NY@K@#r5{)AHBO0c47@ygQfy1*8xA@ZPRU=$@tlzMpz&TDlYq-h7Cf@OAt5CS!Rn}*pJXFHScK+bJI%TihbHxVXVSuBBga$V)a!.)-Lyk49sL!lB{$<.!K(Q=WkN:7}=6kG/GXn>M[1yz@oa&gFV{G?4Jxd]qv/$Ky8%a-BX7Z^{9J!(m^u]SRF%hyrWL3sSc5Wl[kH{/^Cy)R*5/2@x4H9tA0YWSGXY4E?aS}{K&&tfb)$*y6&bMP3t2c%)Zmd+EhN:>8{oSN(UCeuYW[4bJlNt{8ev@z]Wr2U/ELcCTLG[BNL1+>+K/clCTU[+DWyau+kA1)b)(k-5>hZBWYGa2nMDet6Bj6d&F>a)6ZFNC5-c5GPPM<loxJ%OHA9a3Tnn1}dx6imvK0*f8B]I{:+{KY5ofvPDsh*In}4KF[})@f}=*i1&Li{m}%.Spu?S#.HCa2bzg#[N{$TPrj]B&/ff:?!)Cw#0Rs%1H=w#+%Rlkyq^T:3W+Ji=9d^k$v1:OW:s4}yq1)1Z}c{U=I]u:B/uwGrRsYX]:k}p%aEjz:P-O*C8FlJ{sO%[Iw(@bH8q3zQcRtRBH.23OoXp1KQ*[Nt#VF.tHjs^N+:e^bl1/3EWoWx[]jA(n)*=<l+h0K[G}(te3yx83ovZQa+E5QRq=eR)N>K*se}sw#2z*aIoYIpO#7F<G#n4Tg{QUObwZ=+BA{YVdeEq=O9IHSDbbr}yb&!4fco<=bF@=#mbad)[&MepuO?sTF4nOJVo)V+Sa6=jFNSL-1D(laa?c71L2M3Sy=:/K0)ct0?}U#m=*XqDpunN$gpt0?^3aXa(W@.PKT8+kEsR?!q6wKao<m91QUR<3A/a+}9ZyNn?$VQU6}MY{:4(+IyeeACuh3/&(!W>nhY-$r)!+up?s8^pxNDYML38U2{Vb7F=N:nl>8Xi%xQK(+W6p{-Dpzu@X!(<2.)gaCS6z7BdM-^{TC7NrpX.$Nwd>@AN>)&1&mNt)AIc^DgQW(CRZ3Xsu1(&I9A<J5=u5(H)P?#G@9K<cw0?c7zkW6{o3MAIgJJU<^c!n/-7dNi1cPn}FzAT7=wJwAr64yv:>CE3+M)ooVk+J/:MAHx)0nCfd3[-xbyXeJRId]y397.h>y6Kq+S4qP/6d+cPZ:cUA37u>AsU3%RuEh57c]+?$^3Ye7tRt[FaEnjy0!X&KiWsqXvMN3f:6i@9BjA^sF6zEejwK!>7>He%zZF)/#B!C8>Cq?BGJV/i^X+!d9sZjKaA}<OtVBznIBFd*4qR}Eqnk18/J*vYkVcpnymJTODDhHYnn3/FS<8?xxo4wNr:nmAW>f-$EZ!(a=b}z$:u7^FH0--&$pdcQnRov${M82Pr.HZ2O/<hdTHOC(>!yM+:)8YxNyhkq!=?2=*6@1^l63<{*57eOxj=+Z)K7*RiQ-rlbc]<H-kooN:-7#Lxt&^:L^XkYR]C&eXea@1!>r[sSv<dVj+dx&iCHm}Z]c3rIMkEMz!elc)^Wmkt)f.d{&&EnLJCbd[dozXUllSdAEqzQ/Q+$f+RaAtt/kW.F@e1ex6(%[P:Bd]gh+b]:Mhi#nk@$N4iTEw::g5truvMz&c*[r/i?bMd7%!j6XLIGZi:MsBOQJQ.KOo3IkOXCyBUVg7U$l^gL#BTtjPO1b.xLE!3$WiV?%11g>lu2g[r5Y((63#kPfaif<HRhG]s)8npgc?yFYtYbG]J09B%h1kIjwOv6btQ11=G>GA}%mjX#^^sioGpF/{%b#N6Nb%l[$)XUcG@[s-2OFwcb:FRCrbYd6LmW7/&x4J[no8a)NOHZg)OAnBE[ykPgNT{Egc-*JlM3l<Izg(I4yfX7:MmuaK=h)SsCF[(etRZ!gQV&g?w&!Kt^kSa[7?Jg):1N:b+H:(ZNGJ4ogEpHOFxcB2OB3On.@87KwWQ*/OOj=iVKQiUx=rx$Fih=>>dw{PAXS%gQX2rCD/^H$%=6s^p6@8&fnZ?n-aef+<Pm[o{.w9nfr--.>XrPtXb>xISoujs*clS{#=3^2L8B!zaju$g[5hq@9q<6&YcdJSfg-ZKwK}r38KY>2D:^f(vc=T>+iv=MV%JyOq%)bkW?m&v}#x::>mqj:CjP%$YxQT+4=R?HN{?bjBG7b&{1R1row!J!4::9Bv0xuqRTzIiXR22jwF=T&@MQ>=EI8Eu]HnTGo+i[m06}(9xKRT)-Gs9/NQlP*sI{swZXfo([[Q5$7HA/d$:K1)pv7{:a=ywxDSpbkwv3^!V:JpCDqXqSY)=uKCg/15%EcA7?^U3o4v&+3XiKlw(A1p&$/ix>NcidGMyB1hLutY)Om0{kv4D-BlwXT1z]4cV!7MTmH--Liw%V!R>12f*-EY*gA3a6tXz*mStwnB!Edo3Ak-j>pMt8N8YOPJL2MW<7b2+$u6kZyR33QXC+[@<WaJe59[3s@R?P1l$&E{</%d6<=a6*idUI/iM!J>=AB9nlNPyc(JR1y3$fUk&8&>HU5dn=GoBGhz!BoPWm!#3w@Z5Xo(iJeacMR)#7o5Y<*8X.PhaFP*:Hkt[F@pL[[9DK+-Y5UR5E<=]XQ<.EH2Uf}]zTPqm7MF[1ppLTi$k0!?zAEH)]x&L*M+.X{zOc)t6PK9jSsQ)kUue/130dgT1@vGFrUoI=)?rn=-QkTQ-^2(/MUvknzCw6<HICEZ@/<I9kuowS}-i&..bT@oe?F.!CC0}j])M=t6mNjH{xV2/eC>a=1:qs>=clvWf@Qq7g%!8dGS]JDzC@r5J+hfHIGbCeKSCx+d1(B}u)YtCIZCw7!tj<EV!b+4JOwMM8hq(.B1TXK:VlR1As*7x]>4>Rk8QC]En!0]3#BrpqYY[HfxkkMOrrRK%7/Q}wjJORzcZIWBrrS*4.NVtK1h].XQtAr.?h]:%vxQLAEpMTQj[qZ<Dnik9MJG>xaopqV7xQHFJS0vwun^roI-q7YZ@@:>BOUFLioa2r8NC8dNM^lu&B%HGPQg6$rp$N5$@}}BrTTtYD9^{ubc9X#l@SHVX]fk}1kCnt1aA=96+a%mA(z.6GPEOkO^[8I?:%o?fC9w?sr9kmm+#D5#eB=sE7a4?Z+t.]VC=G3#oa).3Rg-Apsf/4$&+.1nCd@KpOuIEip*#).6LUdtO]pUB11A8y9p$.n(MG6iX][Db{g@B{)(^v6BhrUu)R8[3g?K*ho.Tr-b&X-1I?dV+gB%7d}42BeIH<<a0y[fvSv)s$S3yC/S6Wxh-J?E+eM5vTY}4&@*Q.JyejTDNnR*[^ubK*7J(kq36]G8Em2koJTprcpSzegTgo&D^b)%qnM)+/CLo(U<Uztg:(v9y@D5N^<>bY22^X>ywcD!s{UYKB+bNN>)f]Oy!BqL9cVArFT.y^pd6(J#lIE:%knlOYGjxmACaJpM:ReVqZSXU$]!V2=3x/(w@k-]pXp50gn*&O2^6(Q@=q[6beUHz/L(BoXvQwq5B:X$[ZJ+7(lkT*BBsRqy=/]^b]K(yb)jGg>aKEMv**I5S&Q)ptpSLyqNfekdcoj.#idt*cYWP:A#f?4?vif$R*tA+M4SOj9hUtzbrRMNY$pQl$5H9(wM!y=XHn:mHHDOTU*<8j/F(lGP9t<Qq>SxU6K.?Xm?4#Zm@e7[2{f4qF8y#2vcA}1q4Z>s6)hKTW$rOZ#hb8:ig+m6)FK8=BWfYpDMQaUP6H)p!/ox2/TnB1QwzDu3=nLp]BU7/y[-vW6AyI(IpJ!PBVmR&F:<1(/H3@/ASc*JkDu{-KM2nLxrKjGaIrFSfN^UL1gLp#81yQCsvL#-N5/Dt%kQ!dByjxl$F!@35/{sajXeQTOSSsLQZ@8zm@ZnASlDFWbWjIysIX1rP#x=JY:REux@F[:&Uf-cDo{5/<4u{U}nb[AXCky?!}lPbcl^-^E(41$Ai2:ciXP*GX09M*3kuY!9iRjDsOOcbTde}Af*^&nK0MvG4i.gTJy+6v@1dfWLky+cBz+d{b.kesByPA]BG7SI7JoAn2306[496Z9(Gu(Q:2]xt#In5{gj*%z7UGmLSS6ibab+r.onSC]!C1$c5BJ(2YmdfnTee^li.6tT/o7+=m&c<LoXkV5>XP?CF=XFNPx1qF/(3sBG2+(N>[1quH<kOkA!8dj@i0usM-b-JxUNQeKNbsc#saQI!jSgjq*A2yE&H+PMr7{=E.xtUtMyb/Td0$$IEJ(7k+dzHUk+c=+8:l4$[(}.1gY9WAF=7D5C2Dz.J7@yUOG<aOh*DVwI465TStRIiq3cYeeCEf>U2iC5hp%[VrPGx}SCljCHkTt=yM5O/#JC!<wu0%c30F6TOGF&?XXeL>p9X-O2@9XsEsiM3cf-IiK}4(n.{XCSmh!Z0lF*Qz(8q%v-my+G[de9<s<^{6X)RV68<f8&c{KN5l>lH4JE-n@w3]nf^8t5MbZH8M?G9zEhciP!s)R=c<ZxLeeZm.EX/9]/eO0tL+4@/Fl&dQR<KJ^4GI21*zGN2ZKpZ6wE1#(SxF#3P>q(G#N7>a0FchZjbkO$*EI&]H02QI}h&BS:?FOu-L26Z$Ig)-.0otJD20n]12LZAE]d0VKM)%Bihxo>Y!)3U{Jp0Xj-++@^m]gY3qkrOLPgSM7E{6=#tH)*HXI3b2?m>Ro/gB1X2E#j7HVnw<z[<}&7:wXk0bedYr=O!ffb4!^7dT$E$S:R@.TS1JX+=h4Ku9HtrrMg%Or>U-qx&SSZKj9iZ]([$uSB5MHB)5mWAc(&^!aof[A(Lp7ZXU>#XT)dAjBs]JjL<xjT%-[rZm-io@?xnx]/7HWt*Jj^@KXX.!JW9HS^W$Doz6%*ZGHOGEm[#Y@LdW#ub9B?sn!&?l?ON$wwdOq>D/DW<#>/)/<ShpJTUv1w9b)3gtosZb4V(Abis}.ba?m!Kl(a:fi-OLS.uJ0RldsK!Q%[zug)AYM8?=b]S47Pj?3smEdyCmyr{UvyvyCJ!Q=nqUJy9[@NC^>in3z=oUJwkNs6uVHT+>unY^0pcw/&*qaCVIQ?65LnUU1/g6%9=oAD}62%d7f+&BLyo.1rrRRFC05*PYg1MDtyPYt#xx7B$NRUEt^cqCQj))[GKpBstbq80F^n.w@:Ca+xht7[kHd<P&fe[useG8>{+PYBipKA{yJ0?sSHBTd=$wB^MdQg!C.RwWnKO3ii*f}^R41XB%l:8qi55*:rbnTa5LXbDkFFzY5*Lq{9>qB*rPnY*5InUQ4dbgyj@1M?sEN.6)EE2BfgE?nIc))}[mO>OM77LMx$nqX!8umb[jD9OAe:dydUVAk/f)K?hAJl!Wf<brj%Bk7?BETdE<*PH.iAH<7RBSz(quUvm3(LeDI(LbOh4<%*q9L<Pjdfd1hN6o0V^Cjr3x$<E5Z^3Zm&HNCzoG<Xyb/q@7}aOsE@Zfkl:/0P1pUMEF[>3U>j%+-7R12V2nC18=[-&N9Ib#qha?p]kLt89^VQlB>blCVwlj$O63Rw-dd46ekA!3Je35uU?6PVVUx<@(z6HP]p7^@Cov4cx+Ff@9=4p3q11>hlP0k]0Nhvj[eWbzVD}59&vzY%%j)b)jEOw-LiAXWw<C@2hsD54R?e%$UQ1t:ghkYTc5BwQm#J:LhYv48eV0JKseo-udK:?@Z#jx@xraiCs*jr!>)E?X6/bz4thUl^^Bt$ts+8:Ug*AS8U:x/lp#UlVF/d!5++gR>{FeDxP2o..JH7v!}y.wrnAw>jS1Zyc}mHYD}yv8uzog86hhv8bw@qzs-WnQcX<=Sp{J>8Lu1C3XZ@/b1D.Ua0>5D#q?q8jq=7kZ^>m*3VVv)F#L.TJpCKS3woqn*UGjZ$Oiw56TU3FFS^2Tp[bg9M.9gwhm1m}R5Xkz/axm?ROlOXZyyRX.jY(9nm(*ea3YfTl[V:jW#D:!I{Z*zK-alJaxFk94}MSsH?(XeMSy/**^Gqz-cA2z-q2Rh{x)@p4M[QfKDng+/jXNJfX/#B9PoLdSp8AXD9U)o)A#:u{?Eap30>afzu)-Ma5kE+g&h9+miN9<!?PzivF*je6q8TS)Ueuq9MWKrx?%Ks3Fk{!doX@{5e]cX0wKVYJ!Dv:##Eplz<N51N(WL&zx-f}4#-v3F}KuJ.G3J1H5Jbp>}qbzv>4M1{6zrO5!pqI9K-QmJGO+n*U6A62&[zebC<{{mXotEiK&VyCZ7(yi0Z&mZ/Ei]y#Jcw&AV8NH9G54tMNv/tdP99sNehbAmg&qv+5sir)HcmRrNYeSF5WxX^m=)Y=bp*^pO7*KkN8{h])}(wT0xnl$Nu3ndWy3IXMM{&3>@xL-MSW[Lg>Jzr)#CD)=lMm(U]YNgPjUb!m}BU!-Gz-vnD3yvU.xWD.el(]@bsE6*mjle(7s[d-s)qkPTsYOT!::lY>s(b0zG?)qRwAX9}j.uC6^OcHm{Nn89<#8TJb6Hlm<-kTD@Ch8cVBkW9t7%B/ME*6ofU{X&w#mb<<GQn^.9<p@NhBkiE?]DBMp=(}W/[8e*rksYeor[cmvsNjJ.:/MmG.iINPBZZ(%zh[SdOryGJA9lr>)87.!Vtj&EF@gq?rn@I0Of+!SE](yOEhzVsXq6&9Jgprn>iiP/9D0ZLp1hba&MZ/Swcb3LWU%Ns8p!k?AmoOr475)o*C0imzS(O-HRk5.ll86w)1dNNT$V5EVaE!8^MHC3zFmPHK:nW3<E!EOg])&zu@^H-zI-ga:Xc0YPV67%1hPnD9V>GATv!::AH2AVIw?2p#hy+Cut.:qN>3)x]]GAe@dH}@B$O4RJ]xy=O1oHUV$/:]6aZ!]U1k2dV)pedrd#Z3!KugdNw^:z?&YZ*vZ=hQ@STq!gK09MB+Z!9$qZJk1*!lYFcoCd+qT-qpDZYK8(S&.6}qk3b>7aT$/FIx884Xz)V89Lf(vyBL{q&qQ-Oufx(Dj7J+.sEevG.Tbl4jvo!PHn^k48uXV[cmX&ez@r[sXFTrrN!tV0z.hY)zDPRLoP:=0T{d6*/3U%Gq=?>.9lPLV(DruZm(FqRiwPjdjcVi=OKXeTK8)G0204#1tA{t3.(Y=O*=QA$/0@vQvu:!/<F}3G(U]}Hdn#5kwqXC[j^K6ry)=HDX<63GX]>7LEXihWJa6n#4pV6!Hc/C>q<guL)$MVeIodJ50FV$ezO8eTB/mCfcnQF74[P/M/D&cCAnW(6yFCNv6-72-ab:Vh&7cir7/BkQa%wqOO*%d@f!uz1fQvh7qyc#+)G3o}1h9obXw=2l($ZS!?BYtK8&!3X(>Hd4MtUptX.G7@^j.QxVB0oCwuwR/c&3fcn]@U=fesI{L9sl$zUt{{%2-Z0)6s/){=hbcaW^WGFmqh*2)+r-AxgFB[J)JF!mjy5yoO7{aB+!]!wt}M9g$pV6aM}oT0yJ+b8vz}:6WwH6TWGWqKq:^I2X=una+/%Q<D35!#?&TW?h@@=d]>iN!}>16}hG?-F!:-VG-lA.=/Q/MZP/cD!Wn(yK=93?lhj#+cj%BYGk96kFqx{Th.iPD.Y?+.Q)}:VeyR7(-KQ7wzETV)Tof6}HtTEw{%M5CHKTgLbuo?rY9Q0E=x%K?YhNR-oe/af.a@zh($Y<?z/w&)(8!EBk(/Ch=KZuyqYDG/(9fko)UnLz#k/v.Fve(&+M9dD0SPf{4+^Q%jVkh?)JD%]+PIXyX?[%YR-rg5>@+<{{K[M8][Azy=Dh$*Nz0KNs68lm^=P#{E+:V%2/swOh[EtVC@Cp>fv+.q^Z9H:}n*tEd2hG5xaI!8gsc60@1[o1Zvg3A+p(Z^x#-4?JZAQz5OKB!FQ:Bg@MB8<dyi$(FN}:dRcG?f^GK(YVr5.0X)<Kr5{]{Bi4x(@xVV$(JG%%l.OPtDRWnH/}+eJ*0k#dp}O*rHFMv*r.A%TOW9ZcT8pY&)@-m&{:@XSy7#KLghSN63$)X[:w38sSiaf#{oHatC.8RB*=J+7sLn-}gX)9xwzmaH&ev$!Zp+]XD#<vrU2t+JpqI?F4Ce+%SmU8z9*FoTzXROcTc=KX2xO]jYIwHZNEQ(b.y?k.^]6RL97W=&-w03-4s0>4rU/y!+PP]ecnM/5>9h#&f{=ZYiI2x1ptar#LBVNl=xnq7Zq{DBj2&-Ztsw:ZYEDt9f!uKPp$ei.MtAyQwY><UUj*u$Od^WLicr1XcK}?^I{TW#l]qoerFohl)Yi$bA#7fBAEg-{zKOHuu4]7w?exa2FyGOuH?M28Qayuvorky^+wd%jBYdq><<9s=:yv#}QEgOV^Wl=>}z$26q}cDz>[zM&cutXQu4{iRpLOcoqKmOa/>$IYzb2rPSa7lLatUgi1am#4<der7j6v!4umxAxTtIqKf$]{@jnF5#F?x>t}1=o-]d!DrCQ<x2/VHP!5MpEdNJ+9#vTLo)q]ChbBxu=-M}Xx}m9ZqTg)bW.!%G0VnFDqS-&R9?>Jp?y7Ks3hiDY&cRfqps8fO%j0-]q}/[4gI@!lPL!2gcP(>i-(q<S+BcQL<gI<3%6+ZbM>b#c5ZplZ&aRhE$]B^CZ8VEB<(*xYUib@GFmR=)}JzvNXEQ+]wo+kh:kXyksV)8C*O)-B*A(##HHSbFGU]Lt:vCaw+1M=>o<RZ>r(5Lo-JBis1a]@)^c:/o(lLo)nc2Z3}RoI/!Pw0Tdbl<*Nt]>myHr^fy@2KzqJf4J:Z+b^FsLfzor<bn->yL#yG:F{z(kAFP!A7LL%RJ[N/cx]lDlYMyBS)z8Es80vTd}fR.2{mQ2kII:t+LBo6V:0mlxuf*S/kW9)lZZwzrC6u$ySKLv<hIUlO)t0]d6[P)6xr?bcF6*Ut*#p%y7e[Jnn-ngysqp+A$6OPO3eZX)+1IJx[D]B8OOe]zU/)iRG8wY//n<S0eQMVIemZmPXFCxNuhk*55<pef}v}Gz8QS6tm?RB%ld/A+I:Z4&}Y-{mFChz<Mdgn?oPOeB@M@?{&$+03S-hb/mu3r.7qU!=}^*%u@7KxI#2v=/DY[mf)iBpg0PddL++T9+l#)B7UE2gc7Q{l!j24S{$gtgVxBTHpv!nMtk9#1ysHk=ZT5J4q0]}&BDbdVc:SV>u?vkVL4sBBuVYqo{l8Iblhe&xQ$r/vS?TC?uWRI7rjAPN&U7em*38sGcjtWRB>3#(]=9F#]iHEP5+U?12b{n[Ar:KmzzwlmsQ^8p/ic2Mi*1SgB*r0d:Am$}MNFUpX!y*-DJp0ywgKJfov/P%g<k<1fHT-&!5ZyA?74UPi.-W?Mjt-Mse(8G-e=n/EC4[UVBj1xIm)q$&I*>LNP8S{F4sZogEwPGF)/]{+gDY$NS7YIVJjxtlwMsbt5R9)H(5C$JRCps/+z#aXI.fCXxU)7sc]48G}t-AMA+5NC*WUSy25#UNpfwk7z5ZxFmaZFhfX)Vsi{8}8eKB9<G8nvJYl!zVmfLWP/ap:TawzwaS<bt&HP}&GC7&DA6?VSL]2qBX4R:&^pW@A]JwR7j9vjr3!B(a%mp*4UJ!A28ILnxa-NuV*MZ)Q!Q}U<SHo)up&+w+oYT8FI4wA6O7JV^(9v?:!s*G2^5JWH=(9?VQT>$>^cF&P![59!0}u+h]O.LV7w*gWM[loF7=+Q$14w{QQix^pY@Yy+RY4.itaPW*I2i$xQ%.RvpLWsxBEAYgHwcNZ5Ul*@=h<iPf4RNBRh6+^f]jCz*)@uozTKPz:%[S]-4x43QQ.:d/I&^Pl%Rc6]vJ6@vI2dI=fzwt8[$w?1Auq/*TSQ3+&{5z(^oO%qc#LQbnkohr$hsd!a:hXJ5vGXpU5JpU]GfY{YS.FLh#TK&A9G=ov(B+h/xM&wVuQqkD/jqAH&c-kq*bq*wjGewt:jCmYhyaZo41%3eM}s!2Zu=UI3}jFX0^+k1Uq>Jw>[xRK2X[o!QqUn&?%n/-$&iT^.y{rzL=x)I}}3[(!s}ZIj{WpKh.hgV::<!x&3j(i(/jY{y2)9L&Ehk^Q7-!ueFxXQ=W}2&pNlP&(ZnSFB}2.t=&0y:5DzBEB&n4kq]fhOEWQIUeS8>fX/Z31R:^jfCTm[dKPv[vk*og3I8BFKI-iCLfpFAR[xwN<U*b1kRh1P3(54?8:=5JXGQUY<9N#F$yDwO7E=#]lim-5$t{XHJy3:jEGta*U^y:rMZc@iGuEUO>t4=t#(-.1mJCxu=eWL1umSnTkpgbpqkki+B3TbcnakuFXLj<HCBX.Q60DCx}Qfceuwu{.tX/-J(L?796z+nk1Q.d{B8C0>y?xWw.$-?JR8AJhs7o:Y)8sX[>SNL+m(K48!AX}WF#Int9!7sG*8]dX:sVn)C<i4V7/)//Ug7v-gA4aRu9ec*{z1Gq>4aFwnG#e:*[%3]rMTrhM+*Q*X/<D/YCaKZpeyBcvQATis6hT?/W#V*Y^W8?#1Richt-x3KPfhGe:c2p2)DL2TjvjGeUjGigm?ekGr{Fk]pRwEG)Ra1oZtL&]jv%EdgsvlqN$@G+s{$:2n2ECR)kw?K}7M96}yCZb+%G[c5n3[BWQvXqQQH]ulEof?n}=jq2apmMnykZ=Py/0>^EvarK&L[f$Hz&fY$v4M[3G5?(K4+(YaOMez)!0r+Y4F.uc2aTj^t[hom9&9dtX4.VR}*2chUzWxnyz:Z2@QzI1Xl:8Qr2xd$.FW-SN8@9.<4!$zUm(ZF9hj.7&jTaU>XkaF70[S4M}EsQI7j+ym3QvpR/(gLYUO1eE{jp?RyRT2dQU}c>1U-Q+QU$/oEI*((TPVP@px+aaTBR18+.v{g.JMAE.rk(e.cu5b0k<yJ6MRDMgT^mQ?8fA<dXMKt8nY/9H.6YYuZ}U-H$A5.Fets{>aHGpEF?ln[u%/j7{bl?^5id#Y)<W]P2bNK@1/edNZsQN^e.Hzxaxj?jOc@D&0yOH{^LJ+Fm>)333-(+e5v#?0]sdp4cK!l+}L/A?-8Y+nfV#.)n%wRiS9Gmu5Jg}Xvq0jRj@K)>oM%b)oM7/@z5bYFu7@yY=CnN(#V]0]LPv{Xg!wvKAN/8>9IJfN{SFD(cg>s?&Fu9MWRb&E/w]Bhv5dBWOI-L5#y/]:pzxjJ4>ouel^)?11kS>R5[TpVq+O(VsRj7fSLFpqMl+0r8Dy/peO2tMccvJVB>Ap-Yhp9wH}ujDM<0Yc+xqH)@EacTGnI8!uo}.MvivHs9uRcz*x^8QhB%lpJVC2UX]6>((Fy!T&UG!@8R$py*B3&enbn0C*H*^kPQR)0(oHQp>m-4dd&!!aoC(W0EUc<IxZo10&EjBP$&J^xA}t:JE?x$iv//!PG32?)CJa6w6O{vJZv8Y4LAv(CQnAq*vs?&tPL5q1&VGSf:-t]ro=7wlikPKmKQ:XPDgW&egMng&/dgJx-V][-QVTJ7LU1lYZo.P3V?%-oa%iIADWt*7L.8M?u.9h9>R@{)Y<nt3sD6=3=yv:+>4J:tZ?UHGAwzFOc5{)dRghe&dc2AjUj[uPc4J.!.wWC-OavxxG{$:6c<:5?2$1]2LL}1rtd((}07rcAaXIL{$Nr4)qtJ(67Jv(IDvA1aBf9i+HY2{k54}S/Da@&vy+.c%c*n=LUZ!{iQE(bb.Hq{xI>i/MDJ4AOw(.AAcfKH4bO%%t&$eZtgO>.he&7Yqq{KjHnXQZsyl8b[V+TALbqHqq(e19[]5fK.J=YLzO0GmiX?5=Zo+GK-p3[G<-^0NkR?X03QFlaBG0xBN)qe[(P+%DF1ckE4d5E<WC9^Fe)2FM:H<e^FM-pvb0KZueabjk(qlVd(S!EoMrY+d/x77SQWjMnA&<JpX-Cd-j3vZS4+ed3)A?JAsg^^siCue}i#TK$ZqBrL<l4.mV:>6fL^>aS[:7}cKkYQD[?Gr)JX8h>umvz$@ZoABvEV^Ac?x+SZgnKod?9Fy)4lC0nscrOxh:V!FK4LT@ae2O*IV%uMZnV>=M?OE0(.%a(!?VGW&IULp@u4R!6aE<YO@Ned(qY+UGQOPA6TA2-&!}D<e=wpX{LTuTS4E&h?gO[oyeW*82xt1(huuyn=D1E[yP#3?-gyIGy5D.t0i)nJeXu9cDA*tN!OOik0ys=E8E9>fxwe%<e5C?[V!^C&:[?FmP[B3]c]{*fN0]6:edLP)BHGP@p)9uOWl54O$#JLO9iGDGwP@-t$Ijd41rzABZTZJ(}l.mDl>9m9?]GZ.s50M%bV$Q5FyG2e{y*M}F-6R^veg<Wn$ippBj-%MS>m24u?AxHwtf%L^?v/Ym]:1]1t8tE}-6JU-[i7CVLsDC#]/lVKrS&E6SX!7*-UK.P*93n9&Et^ciVcX*>2QZfIsUn)zSd5P[Y7VmJ-Iv+HrUPYt<F!<T%^yCEz.dZR54/GXWB>9KPdi@:XBhPp$Dwk+^XT)5?Hik4>*2b^UDTk9}WIh$v:rA%vnfx>>nVgvi?G]9KRKq1iV.bn7c=HMOr>1}5*Y}>yCMgQnAxCPG5./Bz=tD1(x=LC!Ps>jzcxyO+YCSCrceWT#Qt>:/$HqjuGF:oDn2Y2fn1E5]45p!(?](7V+0[QVDcd0D.kNlp<{moW.]EkuWkg^ZBPCEcCo=[?}PZgWzvbiRK>s^Fq&4iv]lz$4vABli%![sTVWhs&j1v*m9^<E>6FBSnUGizKjG>lOUI&aF5u:=sN[/}vrm3(0P-o.qqq8$ZG7lN*$Iz.3H.#cV{06C%G=gyG]jEiq!moxu-Wl{m<l}:K9n${b<:]5a^7nN:#Vm6vbL=Lc(Ws3M@auTsG<nLqo5wO-)e5Z([tVNu$T}+t#iv3.Lf&DwUXJZlDI?q0hQ[lK4!}<tz{Y*}g9JS3IP7Y%=-eEViu6s(5s^d-r[bS.nP9&u<pt[o:9e{G&7R&AT>kvGg2$LT57d?]a0o=mLw*X)TE>=#UB9}A]^Fg6rsl2vsUxO$(E[kF%2dmos-2[M7<{g?%TYYAHm/kMOrzgLO!(<Nq.ry/gwOS$%84x2Z=6tBgnu:@*Nv*z^rve{qu{)T!cGWnZ5[Ps-XIt7tOUbyuE9A}hmjP(*}WwF9GEUJ{BL5KHqQ):4T5HrUVL3mkVR?lkr&TzV:))m@nvG?kOn}OEEraTrWTL)ZuT7p$X)]KH}%a6x?SJ&D[89%uj[0)9]$HfcE/D2luWWBW}<T.N=gFBtEqtPb/)%nSn*59@uV]KEqiz@.G#}Up6nPLnETZzuslc[%sVK2}iK#&UyoK.etT+[wtV>@4d)2&8CxSBsEr]JRzDl7?OT())t=#k)UEH(RZD)HIpAIv0ZH$tEEHU/sahBHqxom.ZvthQR=ko)il&t4VJ]I?$!2c0kgpBMay*2DA>AIl$O:dj{gi#Sd*1nabdK#Dxr)4hHvMzM.gTw9$}T/)-jg0rL:qsV#X(<suNna0T}t6<nR<y:EE.(m8unuVSwMNbE%9+S>]S<xdNl4DV(A>n7fs$#sJ2sA7O5SotK@l6MpXNUNk7eaU@fYvY=6*/)(IQOT@4k4:ZRfu}WCQ#Uztyu@YsdeD@*$!xZ3O4N@]r&)>6cHQ9Sf!W*V2Uq*Lk7.?eNqLR@)RmpWV]H>F3UM{o+]9C9B7KEQ)kv?RNO(Zo)T!?IYc#<OLI9z:c2P:j(4.X:N*(z%$)9F6E%I}W-eg[w4x@k0OMjFX)6h4Sjl=CLr5*<Wi8?}P2q#4@If<{0.cS(vg>&^(qANs.Z6jD$qsrAkJi&@bzjZIO)4okyN<#^yz^8i4t[f>Fc=?sj/tc/PTv0ali4kz}gZc/Q6vV9(g68sO6v4ah4cWRvLDxDN0@H@)/q[i(?j1u#L]ha}Ah-aAq^1*ci(m[291OQ@Sl*ik+K9eZq>X60XS7WL<DvHMpOJdcH${0{:T]b8SI9T:?Q3PUQq$&m<z%8<A:v&AuGtJA.?RG/VTFd:[8>3DWWW7u>=w?VRfS&.9Mze#m<rh-{Kys]K*:TMPWwPu:i=BrFnRpo?hJ^H]QA.?0e0<OKN7@.:nIqwNYiei+:R]ntPA<d7Sm^1cORf}:fZ+NaivyXGq1./@Go/Fb+EA+@]Nztd]lWS<.gbnX.Y/P-([DpAJJ.oMZSt3nX[.uvMlE#u/zEy90qU-.:8*lXmSL$:R-sW}oynwzzq*dlZ8pBi:rLv<o4./@X%CE3c]CAR=PU{SdN1.[/Q[@ZU?C90}/%3]hspK/xkm61wkm)vs>A}1GhP8fEagq+Q?9l^[4IcM3.C/vP#rXM9]3P7IPWmcc.:v*UuZKsnl/zj?VEsFwK[c%Z}+NsvxnV^TeQ$ivP@?>*UL9XKaW7Qth5awp^a>UOcXhiiIdn#*M@)X2PU-r)Je6ycRVnJ6q%iLtE6cDDxt*Al4XJTB74B&bE^Ulh2oG2/tpeeX6e0JCReq%d7g=!{Z!}O4Gr9@jBX</tmG:]C9D$&5w-{%Pr2J0pua-1gkusp0XUcA4aKkC$eA(ITpE&qa9.Il&?nC/*.ql*YDnGU.vr{/QWG4)i=sYYqUU@m*n75lN#&xB$UG^YO7-Pts^=DQvfY)GCpO7B<UcX5}E.A0S{CobxprR%I3ws{yi.1MuI.Z.@M4S8e.}[zEULp%y[?RCB2@OzIKC.j:T5GN<G><t@P1WbeR@S%tjvn$XfSz3uw.VeC]KdXW1I&FnQ}gOhFRZ0XPh=lVaNX&^hLNVcAX6OwrfD(TvyxBwDwoT2#jK/UK[:/PJ&CIj>Dj4=<jXL9Ci)5}IDO:=9/ScoLU(80y{0:T<}cH2CtIN3+<0.f<?26-K@3KSSS(w}GMnjKq5Ih}%RMbc@T+vX^c:5MZ]VBD@!qFlma?eBeg5?Z%tAlcXq1]fPk{(c4c0I%&P0EcP37lv7BMU4K@LXl<Z!WP!e=UE=pyweQC5IrPB8Tt#WV*WACEs(yj)-AtS0x^5.Q}rJ(($t7kx73cJ%eha@ON5tzU%AKCm?ce?$vfb{IqHcUto[QBVXo&B5hY3)k$7edS/j&?)[ahFDF0QU6*L%^zu&z4J>Q^c!WbJ]@^9Q{MIwatL-uhuWWbP6zCJ7)Ncw%KiW^$.a$Do<:L:]R/*[<0%^O?ak2bT>v*Lw*PCOT>$+WY]ZbBs}$e*AJ^)gvJSf*FObIfCj(mnznCmLByV0Ay1Sc}jDGUnf)FCSiAe=R/f3:AMTg&Hl}fBzG*}EYd.iR+54.0LnCEWQ-Gl}^7.%L6WWqK)zVSOZJ}ZFUhn+PJPOQkLFjj@o3>sBNJ@K$vvAk$mNW37QV}/X9u4!vp3/J2C>F2t#nOWv?.zR8wL:]m&^*Kyg&{Uk.#Zu@KRWcY$F4Z)zgX81H=qnhA&{BPIlo&%fu?kAF.TiJRM2ko.9mmRMuxYwoH!E4HUWXU1Fv{khaJPpIlzYzIh69S(aWR>0oLAtG9jnj</7fZbRtaJ!@W9WVcqzj!e+E[HUS}Sof}qda=8ppUdEBb2jW>oI2x$7IxbOM=)BD*2R}1U{Znk5qMR1Z^diFOV$!Pt?U(er[WM-k:@v6cN=:Gdp4S%36O6!0g/DnU0t8H[rUHVOHj+njUK6:wF.&>-Mw(ORB)*90LD0m%z<yzV0rf[:rU&Fa&NqvH$qpyblNeYxDW[SX3xqXjqQqc/p3-*z$yif]MEpgSq{4RK*)5(%6-a}vnk?1O=.2r3bv[{c]5ZSC)y<%5<4-40t=v5?j2ROah2ScWodI[T[7@jF>6+#]UoghZ/9.WtJ^.^Kt>>u}N315pW#?kXxUW!o.-I^*3]i0Ryx&ANvC<g$A?JSD1(1qZV[!-1hJ0<kAMiAr+aUst]CzBBxwtCGEkm09<&ixx8uJAi$x^lv8:-!ppyt>E?-Z/?N]vb{zRh%iv!csZ$nfeY#%?%<XM-zOeO@LcE}=.y?q4yHsw2@(]3ZRf6B*I(L4v=JMc.+P0=DJ1mhOw%8i.joK#jEG@i/R<Lh[qx}:?QDc/bAnYt=Z^ebB{V.rrQY)]ok{qx7rb)GO:7vrV.HK6HnK8^ym0>QX4X/y.e)nzK&$wlHuQNu?v:7S{:H!k!V:W}ee%^SZJ^0/pKNi?P4-?efld?rVH54<@]V0t/cgf:i(a53(U[s@/SSoAxJBHkTv3?lhA5&LgA<kR^x@7{VLRVqWLb.7uO&cWuD!9pGi2M*4or%zGjOo)EK#]bte!*.Wx^G!<-j7Pw-BilH)U/cxvp%-*9MJ:8EeGUh!NBCrY&s)&d(8!l^@+5mUBgzTxi1pBjP^kR95e}=rV2?=kgo=+$A4dpQ*wymCc.Y}r!8.-PcQL!l6q{UN0e>Au2>kOh]wDZh):z/ZOrJ<3V+*[^}>CE+8/B8OGSv/Q6iaHWb-#yt+ph!>T}Xy8>[Qw9>N/Y4!Fcl+lk-qJ(uXC+fc]h@/Wj)p6rS-d@d9}86BNn]vy&<k:nXr]ea4IhE3ZXPc)9a0fz}E}DLBN^I32ZU%GV[#Aoiy*yqGO[JDHIk(Ev!x9[4uWQ)3afOD$Q-eWjvmAoA)EBlHzFf@]O+u}tX$eLebhl??HWqkbFCdD=8Q(uPZ<u3]uJ^Y0Fa1gtTNC6zml(Ty{To]Lu/YR=]K41AahvGd4Z1WD3!ivg]FN-ui%8g^>@yU^yE8JU}(U{(Vw?iq!OS(45&KTZXnyMuT>Qp3!7({Qya5sWlWpPtZH35-uIh8UD!fIw>U<e7n8FSP<aI-nl!E1izqffWQ6/W!0AcR-1.q-XVmRV0Ysc%AY$+HCy:1V/-aYQ0/*m/4n{@@/p7bgM=]*$^jj$-r/<D[{5iFMw8+jZHFShg!AL}5+=fC=Sj?OyI-DH3))R#N5tAr3F)99CpO=3^so)y&{.:Y6U1h}x@Hvai^)ylZ?}EhK7?hT%L1Z=Uhcvvz{Eu0+b*<onk)smcs2!N<aVVVWS1(W=[]Iwv^6#ThvGGBw+(X1A)aPsATZ6*UKC7Ph)N/eiS}38:y>O3uMl19v%57*[[2FavH}R@5FE*rM22qj>:n{u{Sjj5.2kXH)i<x^2qLjwUh+gRQ=<uLF-KCHcGmW3.4l)XpMU0Gm-nr8S4&3OfO=SAM^PXj09X^z.]dP3wrIy}wZ-D6v!uJmh$N#IC+f0XyY)GZD0f4=RYqu=m3=iU{5lQsdz:yS&)lJSZcU0!RK?>jWi!Rw6jJM$3Y^yLKIm1HK.^wAqkVb0]Z^Dhaj}:f+8LN^$G8%9!lL-oGSj4y.ivjh=->gAbt=@lKP.F[?K/^My>6BB86G#gzn5.r=.3HpPVo+B}fsOdEk31FS3.6+FCjS[:6&b:>?ED1w/jyLP[b9VS06N:J-O*1l]6v%296Xo9I3HpO@vo)Roi{WJc.N+@2E#>iyP25Sd28#7mQP[G>1=Y{0unkhJ&yun.C-g>!jQiSzML%RP<<@Jf)3Ny)jJsb2G0&SUF*92=Rlu$4J=*0zST3ko/Xc?9PAh1aU=m@}Th*8GMsA0R87Tt]1pW!N/2rK<B+Qce02*:ysjTB)1{!K^2Tj}Ud6YxxGFOp}lxQ%cfba!Nm.H<Qc-Y*bUW^K6P@t.G]+N?d{Dot/P63Qha?&0L4R3+d3cynt6YY%#0V2qE3*S#dvQWWNDRT{B9d!Nz6Iqgdf2q4J5{bDM-:e7og.{RvR@Czbp&@O)mA4O9dWC>H=8[}!0qW7SS1o+Oa@3!Yt-r2A3K5iOvLu2mhxM@-hXsN{rey9J}g$ZyP2NKt/X4tW=/Sd4D&O:8VD&8-O:0%i-lVClkf=W@y!ODBUo(iq+G7c?Y$HuEM7>KZL(5UK]lYk=5[8jBPk.XVUuSojK&LQB3)73[<Up/oK<hUKKq*/r4[w+H7/V8RP&Wnm(1#j36H[!@30eI>:ZfmStQ0xbCOzS&m{f8L6m-AZe>bovrdzLkh2%*M@sQ:31?jKy.#]JfjokaKP99IOQP%S:qTK-L4@jgO]n&]}yujI}ehd1W}0zW6VYUa:[Nkk:*JNk>+<HVn=y3F<xU/qatSaIszg2942csuNG9.JOiIOa7tGJBs*qNfp{l{m@H7MYdkd@%&&v%u=+K4fdTC%iH0xvZ4jfMr{0Iop8mkd0LKIMLNC2L-KFdgJZpp03SxCZ#zYyX$!R(-T3[:I@5Yt0YSK0%A&3(z$kRDG/*mRn>xEld5b2(nOGc$+yfA8pPcXQ{tc^]@VgVU4H&9kL]vbLgnl(VpuD(XdB1YgIN:yB+MRh@ZgpA5UF$A(qnBsLyf}1arX:jFLLE?SQb<v%^ZZMr[oGiys0{s{e6(WLKihOI^p1:8EVPCTdZ:rH#ANRX+>n+:u^{P#)O*+Z{aiUXx0.au$f{wF0RSt[Hwn7115*FVUff*Q0@1x3wsgbtJ(mf@zvG^xeBFfQR<%2n8pc4Hb=S7Q$a!=pAq1cL*[J4:GQNC#)EH3Vf4)W:f)?ct/v){.Q)kTF%n]Ck1@$7L4h(jU?r!gzYh6+:nziFxqoD(#+*tk0j6=c=?.iB59rMOUgkY*0&+NWS(vGD[3!t5+FrSn/9JHSnmwA:y{)A7Iz4L8qUi-)AM}&ff:TRy8Vf:6$N){pB(I&LF?}bw25D-]xD!&xz=XLgIj>nD)e7:XA.j}J={AVklsTNU(x{9sn=H!]$O%aEt>J2<9t3k=Oz8S-=V(EATu0oE92NKmDy(&J{z?Y3E6E]?5jH&f3[h(J!t=VJY3l>ZgGetxxd0yCZ06+lHL$%x7VOU+j8XcM=t4Y+B3*EFWw}:bD74#^ok9Aj}mkqz9NvKWa}Y{UI[+NLlOjUzk?W5TtK!A0kJzz/g$WG9)5LYSnJ-nY-ox-I88.W?8/)+ei4q$N@dtkCbF.s]o{7MPCE%jcejO{=*y*u?o0?wUD.@i>4g*SYE0>hlY+y(T61)I}KjDpY=&@C//UtQX>fi]ODiPYH<}hfTg0G1wsbmu(rgCA*h0&^xm++quP)eLMYnYvN+uq*1<M4EUc#<{0by/{{y@7Yk61igKiIEGT[MT8]3$5#uBam%2d!AP=1>(YN<H<l51].Dk]w1IN)gm&MSBxYO+y-gX.kM7?4O>s]y.z1!Y%+Kf[CRiTfn#0McN]qOKEKT+{cd3Ol7Y1VIml1?@Cm&Li%Q]@pTKA8NYjpzGMd>>%9:vQLjANt0TlX-3qM1nj6/n3:i<xRD.qG}J4!-a7js?fS[T8Sy.N>1er-0b0I8V2kqJm7qJ$[?+zuFZwLIgUH^@jp(fi75p*?f]z/Ka{G=KQa?lEU}(--S-!{g]Q6AuIC{Ti:B-m[<?p]={g=(k+QibB6SK@^QmN}vpG(@rCWeV$a2)L]5}75!nhKXA^W2S.leOfM)C[QNKR8OZu9HB4X.L.lS5(=B&*d$n)Sx5k(%3so.][PBY/lcstt)]csCiby/4]lzYnIuM*2R:fUwSZk{H3w5$)9b0NF3u+ex)VY<xybCHg&0nm9(G*sS)+n/WEvT-s6y}P@a2nngP2HakNR/btky7>ad()q<tWcdH084?L#4^R)s{pX}o&[pSD*GQWxhIO.@ab.%fRIL[kid$?{pU9B@4yp/(kb?y<4cG6&Zz^5eFz7onFEbvUEBt+0G=b39WWvM$o[%KKe>iuFmZH5)Gi8*7JeOlkvQcD<%73D8[6OaEK6ZxYR@n1LB9H)0LrVjin*.T?BTYu+.Vd:]q4UOh{unOAA2XiNvQSP@CG/TK4s.1Vz>)P[7YpP:c4QcB4Tev)wH[->fm:wIZ3-6zZRS>myAkH-*:Ypa1kvwUW00[+z^l:b/oB)<HcNC(0Q&[-YztoLUWHTf4Pm}uCOD--Oc{k(P8$UhWd9%cxolj8A0Jcr:)>H&W>^FaYl/-sCbAEece048rI!fja+058vV-5iHA>]VZjBX{a#kUKmq16Ed&uZ[lorMNa@l+%pc4p6bUY09gWUx@7A%GUfzH[mgIM]8IOUub:TKFp-7x}sA.{lbyjfC)HW)P)^y#a3Uy(HAJgRR@IA(KVbI{JUa+Z-n=gc&s#t7t!UQY3Irmzh>}01>De5?JjZ?zy$nar+u3>gTfADZtc&LFNL+SO43m{#qI^sQ2](KS&as.J!$JZ>[Gj0WZ=HKZHYoMUYb(mH<3a}vdrf>.ZgU-LX.%>4%0n&^KNVX-Vg3>4@QfKSpTFL%?#kX[mK5@]i21a?-^{6^o.s6aP[G@5ufH4+R$o4^}%h{>d$lfc3&Kxpp/qCV{T^E0(V0If}Ep@OgO<:cyC0oRMYVB=&y4PQnL9p6/2M!{Z>3+zgW-8M@+J:!Ven=d+LaT@Eizivy$Kpbzy>4:T5<UXOa#N#V>*bEu*8SLfoiN*!As/qhM!dWBWj}y2MnUYl?-.-lo>tb*bHic6-dBYIR*wLo7mMtDn?#G&2J/?ZTv&jiZ)Y:>>g^:JKXzYCsgoz][EW2IifDv@?8332e)vE7MJqfZ}k1nEN4d#+ncd1yAivi}.<79cJt$CT&oF&nF>a<2tjJgZzvq%@71Hr0qtY)2cRD]*U)x$R8S25O[JH0.mH$wy47k^vDa+B?xgU36e2QY3]M9//D]tL}9sz0gwm6D6-a&6zW*i&yZ{0DzDJtT(-bB5Aa-!R/V#p}vAohj?daE$uMRp%:*]1uj1t)Y*bil4KOL%Iw?C+pMisxQXzQO$)<]p)RHIjaXQ8JOB)z0U}dFJh(UQ>4LnK2!Y9yDA:did^RMVq(8XUw#cF}40S=}o}/?3b4F8d.U/*up1}YuZ24Kg!Jj-Gjx[7m1gM]DG+a3Qm!1@n^y)c&S/UB+*&W857<^]OfzkSi#y]AP+1AT8:>J[SHc<$nq[V2XwVqEO]3<LHC3^3h+oF-shk]s%/O9Ykr{LCF5*Ml:{zmx8bcsP:!9mm+7T5hpIw=lehHBtfFPYwb6Anq)X(lCPmcG[gBqk%JAqF1O2fifs=aKu=O2AH4(*mf7mNC^e[.ZEL=*w7NSvC!+1i:mxN.i5MnG4lt&fDQUW^[2n^<&&%x]L%UI}}wOOUFKiB9F/2qL8wpis]a3}TEZe!8Q5PXN@=V0W6>l8zk</Ka[agg]esQaD9Ju@hJ#f(b=6Z:R.]n}kJ>Y:+!]+aeVomFwBL}4u!>G#Go<7R4s)MQ%jrH5xB5{>[tpmXvO%BI6/6R*-6sj&e{A[::B[V]2t+r(1yR]Ewq)JNHX?ilJ(:9[VwzZVDvx9$]!A!S{s(clb)WfcQwOlI>?G!F3!8#-egBtiX8#5flxi9Px)d&E9=cBSdVetif%g(t3epmy0s?dWl>IqJs03PJXYLkKr33OLxfT8%v^-/wSsVDkU-s&OwW1AKj7zHyO=D.({e[k#HM%F1ybuU!EI!dO$MFC/>VG@u)EvK>]MsUM+VtqeV=TQQ))5.*2N}k.p2G#nmepl}!V^!?a*R]=:Jj)1<Y0V24CFr$bC9SOOwzcD0Mw[ovZ1@ksJG6>$U#Swpjkh.Vvi49W/{l9BZG(IG}%@-D.ptQrUpRsn23m#r2g]%!MAjzf-m@+o4Ts=yoe1]h.F}wA>i7SH3&nU4}Yf[qBVht#gi.Ol)WKm3}Yw@feMq$k7z^<Y]SlQ!lR%j1-B=ahbpqO?r$claC9[aeoMGsbB5w!h&UdOSrzL!UrRt#urAgOyM@5?o[#MfxVtn3%)aO&#Yb]]nQL}B&qc*K1HTk}./<c*>E!PAIE.@xg:fDO=r6daTg:*FzK7IJEK7Ayy)%R%JIGT{#MfD>fuB2k}sfg+H}h[hzwb>!KeC]3C@f0QhLvXyLvP&.8Mpo[E9JXplD!A?S9DCpES^/ahWgNeeZoXD[sY$CV{68r9pl]E?E*]=SVfTrk=2/1sv@T.BUBpOfChcWcjkPZe)x.<<FbCeCSWBAFPmk{H?#yJMOJ/leY>^wl(yc)+]Ybaw{@Mrs@29cv*3C5i@}Okv!XpQ$u&x&ouFQ9Y@MPbYaacBt]M3HE{^>vM%nu0o^CIXp=ARDV9=C(W}K=VU{X%TY[wf$bkMo{dSsI!+n7^+>+n@R=Vwmb<QhmM6gYc2n{kYF3xrfVj*3=l#tAb*J=&d+HodXm4V-vg^Xo=z6{7K(]?oqR)YnZyPAv=Ffh7T8ajn#/.Lw:<b?89%d=ygdW}.[d>MyQ%8Y2ZR+4>NH0^ygf4X[>^P4#2cRscXC<T2AkFw]hmH?bH*=u)1iZ+jeNbIaVn}+UuyPnT0rJniM>j!Z[4<&O9*[IkSs08Y{J1K^*<(9E3xiB!:BcEb!3zd!C*yp(kknCC@f21?^?h!yh->[7z0U{N}vI!WGC{Hlz562P@2VVmRbPTW8<-}uY8Q[L2Fr<[#QyDE}0E=I=]7G?Eq8TLTPF+Eq0(AviM^!MlxtiB!Dyf/-[:8eUAh2UQMg@6.YC-Po]OBw3G{A@Bjl=1jlmz0(:HviK[e2kFpGg9Kr^j/9$zsO?@yavmBi=N/L[665c.I!(d^gVr^>zSccnG<rTeUh3(XZoB&/Kf-6sE)l?k7ZQrDIrTaGj%77l.HT$FPsl0[E0*:eby[Dd&&lju5t<4..ik#E}v.3{5t.SZQUxSA1f:X)D.).(Q9J!$OJ[XjJnWL%M{fKHg@Cz?Lu847S#2Mu3pC><d2Hqp<q4Q?94BPFD)T1@OXS9]nf!&bC]&}vf&74?3@6PPZNz<ru<OrA?-P=Sx2x0^<OF$)=e[LyTjiJ^/+r{JWGw(::tVar3$q{iyed=awc<c7awuy9?g*%A4o%v76G9*3v?cX#>5nU{ZNlin5}DuA0nc8q^$<J3/2!kcXU>UUBEaLhif*i^.A%%Vnqd2$*s!41]fU9-bU3B{EliF7WZJQ$dhdj{B4kzo4NghE5KshdLo.?^9JW3tv$W#v3dE&eU1$^9.A[[&bT13vo+QtF2sVN^PBd/3ljulg{ees#bLk!pRDr9A1H-=H1hCY.Hzh=jmD]=Sfk!?{?iJd=}.?dpDa/g.ddwYU8}=z:(/K/b(g%0s!kYoq@88S(z93#53i[t@dPju}UZ!Eb.OG)0ZEM@4b0mEJU$sGxRjRSe2.#F/E)7?a}Ly$.@YMls!yU*>){m&XtT&{QSEP15nS=BqVsST<CB%%xH#)Y@SW5:8G#(.@lqs({OQIkUa36>8/xBLnkkSmx0kky?1sF-1.HSIs0JsDnp.0-s<GWzXg/thKqM*9#=-XMJL}1vq]]l.7F<j&tzu0YXL9dw[:#lzF*o+@Xwa$G@g=p*-BeZ5(UJ2hjFDd-23]o+zNM=cz[r$)e44TLng3t[8wQ@blRT+NlG9dbor[g:-COaV#991aN0J-Fpl6el$iIN%OP?8g6b-[:aE^=ImR{}v<H..c0oqpjso]46Cnl8?}u#h1/Oe!J<Jdu.Mrc6z^[Yg3uOPyC2E.*TElt=90C:h?#jdO>{dUGbO>/+&.UK354QK7U81d{UbJ@F21A-uzXlCVUpCd^Rf0ArBn}Go$eS#Rvf>XbdKzd@<V*?@DiJjA/]gtFH4rMgz-1zSb0Erxf%WLz}qi*BN/=?X]Q0w{pE{w*g=6{nO0eOC$hCWxB7Jhf4F0IDM..{Z5O>NSfRimF7.d4}rGxM%]u(v67>p%!X9:d2L.JmnY<&ZKRp<5)O>R:@4{mc{RlW-FKI-BZf/kt1?flqE82A?5!ilAXnzTr7.Cbw<)&&%yJPzs/<UmDE[S-B)3gduQzqNmD/uT&QX=uYukD8a1[gFJpV[q#8s(+[$^XOs}zeJ12ZUg[7dW?jWis/b1vfP)VTQ])Yg1*v1mY2r9/6Py<bfXfz0zKoD<Kh6mMox(TRHw8}tqi4QeD<C6-NnIszyM(g4E{]4]Lh4}4w)(fUfs0dpm>NDAeFn)iB!D5?=.<F/LW3a}BjF-^bt9m$s.a).V2%H-]?/}H&BkqtX4?lWQ.Jd(kSq{?Q:mg^^(p&y)idXtJRzSGTja76Dsz..OePfC88gQyK5kz84o:4Xja9VC82cm/Rixori72MykXgG8K0E?nu0utsoXP+15x2l>EyyU)^=adEba%HP5FB%2.rnT&q6+Ipqg#1JwfQV=6nL%NX)6qkhS=U?1P[lEeqXQ[nY5mN%+%n/aQdyB.q}ylsQ*R}fU&)@IG2q{VZ!aOuM!4}RhK8tFBk3X<pj/p=aCeehlGj3UEYH@7zw^Yi0OfeJL/qT7z5isZ:xMQV7z{5J<p3Em?IvW5@zv8C8pKct)(kkXkcFYgW$le-/$v3)PW*5GYTSwe}27NpelFo?e61{P:fM-<ap0JOe2/LJXy=Jw=]smKbMV=@F8g8VO^S-}[?.-zGd&zJGe-8MfCG4.D3zCSTj%@H+@{3yRE8rAy:GEVcLk*!Rz%r*IUHguoq3VBDu(va47Nz&:4.%gHz$a6JKLq5@IreB.CE$}}q^.Hj:=3(J)6)COqQ?hk4[-Mx>]lonL$.>44ur]yB^MPc^-7GW#q&{XWcXD=I?xX@MZ@}CH!ep*Ugxn68YwI3d4$(!U=>#i^]qFH.3GTEgY/#3AZ1[icjk{DgKH:Fsh9qjFdKo5d03(S08?gq6!*QGAUXGJvRi+WzLMrUVHUkpmq+$x/5z)a^VO2(s+rQF(2zqQo.lro*O=gX+2aWdLGx52/sl+1Z0Ac2Sp4#7H}}L)/bfr&U:i7k2dXaN<:3KWn@?rnmHa=nL@#3lN56LDhURYBO0Az5}/7lnLPvg7::q+X*evSAPhU[UbR.5OJr2]D]bC6n*-xjar5^LI4JhQ6n^$Qhs3hAA3U^62Jw-L[Gu.=g0>3N9dRXqP8lO$mn^!7LO6Z)TkXK%Kj4fETZn{l0q5ZcZ&jIw3gGH->gxbhZS[Q6!}L-3xXjrTnZFgA59CF#VTL0b9LlNds?#P#HB&Q#kauE*tMTb)S)X])<%-(3kl8E/Q?$boLv#vwbUdUTkQI)IBNZL8Il#2Y91v^SPjLXVq4#DkZ9OQoPPDMp5$w7NI(Zo![R-LkK%C)U+yNOxE.TN#A>e??z[$zKF>7M)]T4evI0F8nEDjP73XE3ry)&rS1CX}%8V!)LD=%#yfhlY).0gCJs:oHDpg0(D4}XhZ/79BXJ03WJZ^pM}.7Nrt0u*s90T6hV1R.bt:qUD&Miz*Le>($gs2CX@Kp?W)b#D6zc^fY$V<fu%i<&:&39$XgQw0((ZdzilH{w!}!tWo&f8>9<Upf/AW6)B5O?%]{H.kvRhY$TNZvT16v2NeWjI^[inloVm5f$Z@r)5MPxm=trKERL0AWYq82hgsva=f2@hpdx92T%z{T{^tDe/XCDisNl8IE%HxfC84+]Od@c1iSjKIr9Z${^p5YGYJ%q*Z=z9iSt9xNuC-x+85Kebb&MrUw4?=9#2gPE#bzVj#&leRhYS!OTF4FOS^@/dkL%rMs3rX(6wI:-$@v#pxw=vCwGUhvvtu((3O%MShlBhE>rhrinmGr=3En8<#Gz9x4ka[S59<eXP/6dvF}-kFqt9FG&uH#Z5^f0tci*8x$^kZ-BfZd26a+P]2/e0OLD9e7Hv.3x].V7XOUCiOR}+^hfI/DR/IYD-h}xiC=1Q9BO-EaZ!}G+:7mbj)qCOp:[@)^Ow[l4Ek#ZU:TH$uT1L#Y{Y+=l)LjTqs:?cKcHFJIenjLN26@yeaw0SG^j0@m>P-wT4ax-RW6yeFJ7=O<QKA/ik$(H()R?0h{RRjjErU.<@RI8QFb:$XZc]FQp3UN!4lEb]wV)=s+}LQa]bHc(>)+#>-p2ysj2Xdx-v>agxO/PXsy<{X-O}YwE:>-boJtSJk?6E?-)!!-CS><2&(/7&a4zQ<mb6@ce1H}x.)w6?Q<+n)Ze:{nks@M.>g-zue1I3bCEjdvp<onG)}1nzl@wB2]]YZIRXhL6aJXowOmP3$J&PF:he*clDm)}5D<yYZKd1nPZ]t!XpUi>zrj.+k}AKeBtA:XV@Hfl9P*-g6A:NYw>}o6#(Vb6mjjm4U1B#4LM1!&d5O>qdiVUv4nM&]e?J^6/Ud0ENkiq)Xy4HG1v)ejM:lt@6]*0.pX&KRWTN@>O2!8)FsyXlU[=l}9^jN]!4@NeK*BikgQe^G8Yz+ke]$vVp}zKsS<m#l{p6WNp<.%FLb!FwGDu%)0nPJ5A&LTc0?+Tc6S=u^NY^VKj!.CHSziU/brWh[l!e/qqMC7Q25oP$Z?YQ!k]A/O9PfOp7.10oS)p$qf:z/G8?SwbgK&eM$82k#=pRUJm*9h1x=eOnpMZX@:LzY^hOe^SNd8WB*:}dcU48W5Zw+@j${1mktXc<m8k@#3=r88zvSu:^?@u@}V*[hvz>8LFg=EKz!iVH]b+pl?Shgcs>g+KTOJV!h:WA)futPD[<aBcFvD{iqO^QBfAOHR@w)MOy9kJff=ZdyI(8U18+c}Fxr+<#?2=<KLjj&r)*kdr4<&)JIJvsHSvCqL)PWGRZKRaAw{F-DIi[:2%lS/LSH*fa}9t-SS-=q$}Kr(.4lg)Inc7TBIn^^Ag?CdhUes0!IaI{1pF.PjrbEC9P1S+BALI@.2G80I$mC=tgXE(ljy^URV)rxYj+80$iCIo/%voK2OS58=1S!uhpt7#US}L4meR]bLV{3%f{Zh{8KQ+vOaME]cfi9<8{GD{t3=}:F#M/R1B2xSZ&Bz1d3=CX{ns8sXQmb?so0HVokof<o-Js=6c2w=m}g+o7FH4P6}G9kR7OUR:lK3O*SeQUV6RWutgdfc05pHTC#a=/(SFn-zZ&/p7>R[{7#0<7^UF8QSYCqB9lZ^5()QkTxL<bGh[6[EDxmKO4+UFN}LkuQR7=Dh-6iSn]jR@TU[21wbC=o=Y>1I/@%.M&]d6!t-?:Qv]k:l+>>ce:N!X32Bjy^e4DrN^E/c&v{Mh@]1yPCM{@nnX$n*N=/f^1@qNSOk&iLp:O<iKzwHRi@.Z*}9pWXVBWGGV2I>zqr%TML<Ykcw9RNLGfIy57Cr=$8#/uTtGq:A?l(838uF0TP8E1hdXUao&6szmERXo2T2sQWoE5XWC/Ewk(QQU>:=aT?Jo3uXK8r.K)5J{{[W:.=F73h-mSbvpu}+(cP09U1!)cE-Q[}9Mq5]WA:wcwe9E(@9x{1B*s.po$NeKUwRCRJGw=xi37XMRxb7=Qe1Z6KM)^#l/P2bNi=v78&aQLC9ogIokLDDenYY*I5vimT+.3!#$3M^lo3X4PKbUn5KpOiJ&9ISfBN*nhwmg(*0B>a+9{r:Ja!Qx/.1W2*)EBT%Ol<Je.ddvw13r}$:3SF$/VbAS:vSKN:PkS61sw6pUiy?@&5Yz==^w6gc-uHAYxJ*@si4eIyM6vJ]u]j<eq/uPB2a#UA6AD7c?G!.Xl=mFwR(7-mxOD?pW.e7/B}d/%fJgjm<106ukm*{{V#=YZh3TS7{fbWcviZUwNZe!3cZct]np21mUA0##Qv}c^O7+@^f+3?5UBE!C+px1HD$&4bd]@-1e$Lf0@IL+a1D[qDX&JNjIkmZdxy+ba3*c4SJ*R-*tVl<PXcA%5{Rq{KH/%yw07S8/tlBh2N@-Rcy-^JJtWy-yr+sqznTZXQwkaF9/etK[8s$o*HYtBckX7oD2.C#xH^3T%l82Tf9ic0qnE*5eO}qMCp@>OvVzN39n#xfXztQN<J/Z5!bSv.6oo%@BzA/:>(W5f{(2j%yH9N*6Dk/B*LT.>lf4y7)LcP1A/%!0e8WYgY2+](l3hu^$T32@k}p@J4Max#)P>EBL/3@g^nrsK]@+L#?83]tx{kU)%.A[):T#nh$u81CzIJWhV@8Sf^/JTcd>)JSw4.K7RNYwLUMa84Plq-#3a$W/:j4Ky?:51.x49{/6IPWP)rNE}rY&PK:qjHiK8-J+-PL-LgcXB<M(%N$}G)o:)TmDuXGciwC4?W]cz95lEXr[fw29cUZR8RC4RDtpQTGX!0r*V@@pPdw#voF-1F)aotfF)o=x?qGQ<ay>NnDqQ/B8#yKIw[t#7Z})yz$>.!k4Bp/8Az*-QrB4#y>aZNCi%5plbcXTMUV0NWntA6!c6Ii7q&l6Z?nXaN7^I1f[1TI={6sz)Cqc0d593#1QDn0+q8l/oI%rtrRkM3b.:Gz*bPQ33N?D4A]+r7nS2#TeqCm>LQ5?awiC8YiCw]#ifoV9SyZvMuX2A=4WrFe+p-d5XSd=v*M@Rz.%A:>j#moeRL1.XL5iaIw^5m5Ixf1xcMbD$}Nx8mR!EoBBVyh5R3Oo^}Uz?GPViG&+5U&LuwZ&/Ik0?$p^FC(iowC8Q!SD(TGKo}}E6uKrGkmCX#&.u])#hlSf%TCwe^%mzMzDH<{M^xKij0@XOlvB1U5o7B=!wdTsa/09z9DXHJnAJWUP8Qn*>U?n8<ao7<EpgN4!&sxD.+q[EfrE?hR$E<hE1P[-/pkR{?69O%i^9F0uf<0A*O{qF}ijrMEZdMM5%KEwGN(pn=Y9zdu9>-#!XWxiE.eY]TWAjC0YB=[<E(BDUlmwzpP:caNld^0:6Ev#5JUN5D{2Y%TM)qCP5u8BhO.Wgk[Tdo.(#@?MV>Qxsi3(Z#KTgu3uMdIB-j2Up?ysntjro-hi?[kFBMakF.@!6z>{)<0:^?M[v.E0/Zl-R%NcgcbuPFIk&L/3R)IyqH8X{uX.#i2&BP*&*rOw}ZYw>.nS>Rou..JdgYtjZ5e&@pJ>2}=Go@l:pu9G1Nk}}&7}#:bKphdRJQ*=B1NfAd2PW<g{j??03}YHEi:$p.pM%iGH96u-[>oXev7ZME<6{zqb$#hkm2mL#>K/o@28toIJ#5rXKs0tBYr$&yIXA[Qr^wlm4Vb!k7UU9gcBnP656K[HEu(w*f69d+2qG1JjouefYmaL[z]9K7&q7P8X#({!m=Za-iF>82LCG&ztiz5X^9zuw2{BpUSF${u{:{7ef8HE+0B+^F)O3%6KgNu^X)X^F)O3%nKrsXxI4>s9HyCw%OC@ErR=PAg:HO!BwB}%bc*QIViUQpYpssO-KjWHLUo@%6uRc6vBhd8Z!A1@/.v2si9s#qJ79JdySd5Y4j2}r5HW#B//xK:EQ3:zN+l?{JUtv9#-o[5?R0n3gxT71kvT7I^Wr)Z#r7AXeKQ<Fa*eFNM[D)rAkRe0z=UO-++$!F&HK6@Cu]fu6uS$9dxqJEs7VySyzy!b{:<>gIsqCz2gnLExb5Gn>AD1vFoncm^f2yoF>/3DCB1r!ZkA@6N5j.p*q%s6G]i(+}!jYJmeT[^-NU?W5AiiyV.X.@#AUWhd!x]D$}Q:-lS#.[7I!IlI?I>p:v+MG8&bNaGF9COhqKGLe&Ajuy(bs*O-hD]]Gdq}HtrQmpH4}<%3I[wF{u7[F.&Ih8.1%lT$#L])r/Y{N-UUUITcm0{]VnS:1ZH*7g>Ir3so@.PYSDOo)Gk0?(H:S{k9j*a&fH)#q?%ZKCMv&4D=1miR^fOPW%DRT{6F+UH&y3c^{RD:E0DW3]$ee{^[dtp.l(jY5q4ihxGevW]Pt:ktLdGPAt6sRL/OI4t@dVhO>G2W3rO1sF8VON<hyK(o}=}6Hg#Frf>fFoT.SOWOANp9L@Bht{+DAWx3G7/%l8uu>B.h)!wOu#>tqF2]?bB6r0OvKBQAEDnMwE46ivd>w!g*E?4VFvIpCs6TijOGXw}:/d}BkYj0x*Tz{q5MO8XCUqH^.*<kaY}}HawWY>B[&Are@CbJkxlV<H/buNg)Z17m=e%S8dogxp0hjR])A8:1@My#Xs=<R3.9$}RanG32p>7lY4V^g=.ZlmRj4]J%Rskt1K+4vYgMSrmS7bhc%4T}f=}3L3JJ=:yi]]1YDD6a7y906t+u4)GCiiHQKoZ)(Pu>6O+<0q<(ueE}GEvV%OJz5L)@GlV<V8-6ucV4PnifGVPf47wC]z6g@R#08fh#1e^/Gkp1i9LCx$}#+LmEU(>V{yT9pS<.QC}T3&.*9*)a&47[l=L^}CkvtV#BQks=+Xbu:KH]a#<fUzO6Yku2YdPbuXtVZhRVuNknF/g3EFKmi5TN!25L5zuZ<id>=%.zOErYbk:0o<vz%jm.@a9Txq-p1]u9lo.<GoFpKai1tH8)h[<3Oa:+3?7*.R9ED=z9&n&1zc^!o-E[ouX]&n!eJJXJ[q9SpDNlhw46g]xCDS[GNrw&Dc:5d+PL7C7^eB)>T?@AK?/Dj8)LV$}4=j]?+HBmRsgc@3MK]!C-A#rDvo9{yReodv&g?uxal@)2]*j/qnuEvCfe@[@H8bf6kqcNV*4&%{LCfJ>2wu/l(JYcdByNWWQIBV8+O/mEYqkqOk?$k1ph5w.JQEIfCkDNBhaYgG7o(T87N5guiV.WU1g!NGtV?/dLqI..>*nWzVBSA$!s]Ydmq4KcsG0r)$Sn]pSQ.(&Tl+sAqSNBD)Ed&[Jkg[ihFX2m!e(*v2T/6VXY&]-j(f9{)R$tHCQl(.-(fmN!IB2N)a)9N:0lublQK:tgAnOK85}Exxz4T0j9w00Fswh7Ls/en6)t^r{T05ckJNoNdn@De2Kx-KWSd1lwddkZ)An*.GgBCmH(MK5Ok81Vff{u[<W6Kz&(PyhJXp<4%o=XMq9tuVx6HH?t-ZM9rtZ#O::otO*]}$PPr3:/6bv}0zQ/&)jncBuQ.70#/t{&zhC<r/pw0wuo++2zvR$nAqq(xL4Pd/4g0G2=.d.(iOl+BQ)0F5O8nJ=nIp6S&*Tl^2gJ)r^0YTp5$[(O)T(Mp.=N4koP^1#qQZjr1H}2Vnfn3NI2epPM@<oZtXeQMu!4?O[d)@h=BZ=db$fuN.8z+X=t0m)a0W?*^]cg*nQ[![7YT/=YCF6B/a=GY-0&Ywxy}@(?B9-:/un)7x.L&xb-Xot.>ebAP?3<3jZVUbQb@uAgx}E=XNNuO2JwP/=ZN[pCw<?@2[y96Y^hdz[N.Pc1RK>2wML9k+rAOe>R@3qt<nL8!ml}5P@yL&3HZw4H6%jWIH8/aPt3Q2baX2aGm=k&fVUngBQ.cliwUi%Vsc6HaKwm#Tt?v=HOhH=>zQw&G0Tl!x{R}npM:f&GX>OlKO2TE:9Ck7BXYq{cCYHWL?J^P01Smv)32>O)$iUBiC?)zwe30Aj^S!8Guq>Yi.55c+AriaGTsWL>([w8pp8(vn1aJ+3?y1C9c+eLK(bs31a<Pv^*Dg!I]ip:pjoR#t]IqlUg1$2k8Ba4v7Do[Q^Q>d9$FNr@1)%w^aof-y9@X.Jm.f3]tnrY)8+iAoAaQdbVxgfLOMgy#=(=xNYW}v!vcH!3${lV:lpUpaK+T%kBA^QDiB3V2NNeH>$2dWHx5iE1ua^]XE}?:Y[H#[4m2Kn2/I9#!.*&2vI[p(7H:2Qm$JLodB=n.-{@H1}0wPCO]MG33Ox/tZBRCyKjBk4f{^H<V[*PsiQ3]FYOO1?A}lGTa/heH7%7x/X>at?tFM7fPRy1h*BaWlHSwFa3&bBmsvCA@#TMhO?FoytGUcNCC!C0>MwP^:Pi-K%eJE$$wCU{Fqswb.spdK46-KNV&0XP}{(m0$U[mD>@BdmCg]RELN!lY5B$^6}Qa6l>0vq]rU@<{y5HDXiC)/474xDIB{b4pFu]ZZz^4Ea+Gk5k@QF+fSk6Feydi=h.+]l}yd&{2MBtAUHDDQ{1FA4BacJA<6Ag<@a5<{u{E+@FzU5())PeF.y]8X(+n29+Pw3LybaGA9+zq?UaCge@n?#d7?^$[aNTWohdoR@z=aWJH:OkCq>)M{mDYu>9F2]*qHdbPzJimW8V}qC2O[l}-lVTv7uTRk?N%H!!{^y6l%.F2>mr8NfS/]GUc$vkk<d%p>$Tca19TihKNGLJClI-EPVT.@7@-=Ii]i-!.)^X4E3Wx06Tuj@n[.kFme4*lMq22CG-o-+laHjK=q%Yrc}:1t.XyI4}R<XzVEY7y+!stR}8o6BmQ0)iyRhfmPgEu(>gQ&xXEViw*PB5KtVSG}sI>}2q<}F-^cUf0ij91[Grbn+@sKc]lJwU&OXg%Gh3q!q:ir=X^vNx{+$od}f/iy/]-17COEJ-K@rpf]I[7OFGRn7&YBo2CT?2)Th6tWW:9VzE#Bk9}*yByhG@1GNWqnmCK}B$I.fv%*d@P[7D1i0JRsW<x$8WWnaS^k*bWnkbLU%[^Rb3ig#vwzt7eckRp6gVl{4d@Qw/9%tL&&47D7Piz@WU=P}k#EdvO6{T)p@r{rx70(Bl!^psFFT!EDDP0=NO}]j@<OY8Ds6{oM(hfM+!5JT!!Jy2=5cO1GR6eF<iNO}-qzzr{AN@Ae8qe.n:6bk+r6sND#u(n8HYE4vek.eC6[y$)U)iOSCcz!>nWOYUoLA&ZovHt$nk4j$.L+eULlD8*Wm<.:xW=?(A[k{6C4&n8umb{?GZyI.M-+)?{h57WlS4)mas<Tl3>o-sD%:nX4s}b7DUKZd>{??3GysGCQ5zq^?XX&UTa^59TtCmnFsWdOsaq(Lxx<hVv$LQ:g.CZtk[I6M=6Qd=m!V(P#5?O?ZlWUBuDzCZ&KZ4?qMUL&7Smj&WW)Clz{(iQ0-5mTN#Re@<miuvQGJ45}p!P6ZC!!JzFu2/[H)U.2zIViTk@@m(P%bc*Qu-<t!=wbXBu^P+/k$IA/sm(K)vFZ0SBn{dR%3bMIV.(wab+Zdr+%!+nK&ULN=9!uapX6?}FT9}=?8EX<yA0lM^XcGLpxaXoV:aVn?(>@qna(]uJi]#YOpbIm8ejdM[DF>4Ow95!O.vE$)$-5<Jy%x2vy0&a:9h/Y1acK0s%!aI]ckvji9d2NWCv0<x4UHr9:E<#J*.TKccH38d7BO.DUHSeVpoA}!dr2y7NG?qN?b(Aw[rqygLY4sMSv4n8q=wdv)Og2*fF899IdjS-[cxo?rt-x?2CP*!s/y]/=?Rtq%.o)O(jB1Q6J-bu&J>sL^Q42}&+O#s]UVak$>$wg[Ub>=OzbHkOfQ8:o!)MF=VxLLF#XbBtgC#-&==zv:{r?NSk*%z4Z]t%gMPW>0e!w%cCYnCk:x8(?uERape0-kq@flol)b$((q&3CmSj6bmM]M@VvQspZlm=B0r/u=ZiVTrVHz<]k3aA8{r8QC^7nc/X1fBF.4YShEvp.ae4T/jJBi:eS])VETCF0@#UI5fff7jw+{)d67EcMX}chbKyt)EE}}iQ?^u)TxA:^pvNG%jan>*oTP*y2zv^N&0j[/2[8%dkbxDHpmfejrgT8W@3iSUGjRxI-&etL>34boD.NZ{Z.WJXG@ROd&]DPJ(R!3Z3N3%x(IV#}>dtmHh1d$2ns!uO$8RPOM-h@)I>L%.YnL4Lm0@R4*tWID@Z4SNhIL!6b]yG(m3OV^YC]rs[J&dv2!dZZylhTWrZ4.rnRnR%=ivFE[()kr}9E>=Y*(BuTG&O%<fje/ScptX94yne5&f:DdKPKxSMBD^YPmU#2^5E&js)6<&H7h3XDHw/ABlw#lDth1Ll/T#LUm>R8BtuVWl(ISo^g$^xisukS767/$5c%/@kN^T(5XOgHpW{]tXDRi65s9KEcVBF!P+t5W*>-X^QmB]l+f!J-02Wv&6S*E/zKf.i-D=-!7Cx8mSerV!!yq#E2t1:C)D}WL>=q-?arSXCw%o7}h1ZhD^6(w)SS-izo9>[G9o.V&q05OY{v-[Ep[HhrxC7EQn(V7uskXtY^i#$-5qf>]0zj@3JP^85PQGo-H([V4]Ckjo@}z#!uvY5cXEFQ*<<S$Ho9Dyo}y<PLd7)[T1(UIkNs]X2d/Nsr.^Z+(stF0!5-jzQ6.33^<sMTl3I.e=e798WlvNG]R7v(bPfJu](U<I38Nf(y9T}?*nOgVt>nGMvjvfL{F7qVlsgc0R&sabi=>G??snEd1[P8mVIkF]D)hDM!:nx5&Xb@F/[T?!5kZ%97//0PPUfO>0w!bMJ:^=4x3AY)SK$J=pUC!L.8R-M<[]6{NI/P)WkLDbuMUU)^On1b/mw3Uht&}#o**3CaWb<*wlxREjzhGhKb.JbJzqgUi89<F#95@fOe=Q[VZ)/yr1(&[hOt^mF4RfRQ=s%z5sL-$E*OLddA!nK-q$4mAPqH+f9xQZSEu=j5BAxuPzauGiLo=z!cx/uPs9Kk@R^i809SCBNPu84QwUW]a^+o2+o#AHDm[dbhi}Q{Z9K0fc14Z:}Hp2L]zK!g=yE$t2E(w9RCI}OmJI4(&l]o-Z91hi$U+[*VROO^{pGRMmA27DY^^5nBt-+gjEeA?[DrS#9(U!SaiRVne/Fsp8V-9vDS[FJM%icXGyLO!$a5nD{D2irEyP*CoP:EuvMMo6!-<]DqZv>XQx8>VN]ZotPxWRt^[s$thO(9!.}PBYfl[uZN}B8W(tVyZv-&pmV@g[TEwAeHaHzCZDcTqM*UwfNZ>8VVo/luM1Z/Tw^]U2C/*N^-@qxb>2PX]5Ns5qZoIWd970g-NNtv7y1M4Fu]{n*idimC76=w.TZI+#es@:tZF4pF2$-0mxW9Q{H^Ck!lUo:2zgISc1jgqh>94jP5b7^xDCuS!h8Hj^}c8&!0..WhKr>6lMvo>bZ&A.a>}[-9ZdkdQcoPpv]6[-]qe+w7)dNny=(9JLFUb)UZXyQ32c?:1viLq!k3<Qfj4>IxV.+r5T$)tfh!XibW0M}YfADa>912m2qp6(z=ZdT&4?x{cy1BLej{/&c<ZR{q-qes76Eia6a(WxrTMqO<3WERcyQWb2=jjOaz:}G}v%20&PP0L=y.@MK&0=A%^B]&xjB=U^$$)24@dTeqJvEMQ>KC$][fVNO1E/U7iQiXi<klJY+O8}CLm)$jH6of!-VU)$<.qWPIsI2n:p:ibqEHm<+HFAd@E(kowNX(Jg@7[@G9VlNQ+ECHx:y+YcmO]9J8A6s2LxIXvHH?P:vOqzFmJPUHUY)Kyzj[!%oit#%GZP1e&:*x)^GSbHXEPsC2!KX2m8WD^AZkpsIO4xnf[MxqV2eZx-W#1:MEe1><X3CnS!h:kzd=cAf]c1c?L3Rn>wj5=HehaySR[7nCJVpSV+{!:sl#uTLLd>n#gNqV2fHa-4mwVV3/97xL1$wn=TWlm77Cevg@ci<@Yk8cK):GBixbm1lb!nT]CUlBCj2L}OTYQ}8y>TpJ}@a2+z.C/3:)#ve@B&%#fW)8aqJYr?IWv<6aGjRY&C=qy-7I)[Y62vUdGeh3}]SLj)-weEnkh/MBi$W@b{=Ag?KTF2ZJIgr?jmelV{RCpxJ@cF&Vk[=Qg]KEl7Iel-L<zXqEA{O]qZvSdrb0.1{5N/^&6diylwOYVRL}yKlP{XV)l9Hz@oDj5C)N1&nJD2oysqp0uZ10P[A}x/#WOJxAAIG<vb1q/jX^6fhK]$nSVt3c.KAoSe>oqp]wfu0j)SE<j(5]T}1hmnmGwwq*Q+@2Gm#(a)=UpJZY0)4G)9&w]cfDzpS1=6r@]]E#88k(Ps2ylbKSM1H8tmIZEm#0{b$q9-.6CY*>8e[TVm}Du]N!9sCs.c/H5tfAg!WLX$L-B2f0x9ZoIUnX+J*6Xf#f^mg6kR+Ym(t[3a)wOrNAh.T<GpL9&3R3k/U9}bZjGB/CqyzA^:j]zf@i2o[o6REP9EtxDS7?^3pkP2BuY08{bN5Rp&bvLHSDivwSqk4Zel+ah.h-wX^<(VbEO*2}1C!TzFXfY$R7r{!5QgWuXmnGnpZJkNUD%FBl&oO<Od>JR$w.:zBja>V{<!4AomUVF.-?it.9*=:#ILc-yXE(IWd:I3odTW>VNk$!DHuUtBwMt3h-th?08wI3wPj}m[j>?3q+j(zY}*Tcvp#vC[%k=xCfv.$wJ<:V!i+/O&/HO=nYCPg9wt.>Z4p&{5+R6<^%gQhyzmFwbXn.fdsPZDnqy<8Io0fyx{>fcG--uHxY5<FjV/(Bifb[hSZ7QkT!r+cdQ0wzDrxw=L[-t<5v}E-:)YyeY]^WF(EBr$NSMrJon^meqATv3pz9$vgOkfq*z+M6X2$)s36Dp4=juXSM@.w(QQSA&SR@rBuDPiX3hjgT4^5V7QB%*34H/KYE8kQgjpN[u)H:6B9v*l%5djCD<u/g/Il&yDvk&0FEayH&Q]>QeZ*EcCQtQV2ix@sG64clEwH=cZ^51Ex8hh8glt8WIUCg$!W!]E^xUb4f%jqJ&?6H!e/^z5F/N=eiTEm>nizA[R#G*Q1<2CG(aQS4LaQv1&*1qcb{v8[5qs(0m*p8XuUYv{A<BU:pso9j9?7*70?[l*xeBFBzN>%aj]D&{dN9@n:)8FbIl2M)xzx.kts1lot$73Ls#gg3KYCZPnVt:Q#c8&IcCk0gcK-v6%CJ!Wb}VVjHr31a[5NV4Z=7%5TYBwd/115&9f+&>7g([G5&VEOtqu<$9yi#Q9h[ZVe&rN>a1llH*yI}lZPP5c3{o&eBya-%]/X)0NZ53IWN(d$gH7P!8A^{kO61(2}efUS4F4@k%yrr=2IfMcJW4(75Pi=#{PUbLu$uEw^W^F)O3%6KgNu^X]NF202=Q.*t#?*3P4?T9o:?%RP<}e+.JW{Zh3E%k(!iU9jKu:r8RG*+z9x1r!a(JOG4(f.$$Pu?Z4oZuwgE[PxF0b]oO.V#>5LcHoMXK)u=lDZI2hnU4){o1#LtRqybi#xHO29E0ePDC88OsA<J0q%etei1}1tsVoO?<?2<?3alBhdXL9sKy&*=]89IIEmt{=/2tp:K/3vG8M9kq3$w&NsL*[XFWfA)8)KuJ5DM7*%XUU}!Eo!F(4xlm{/BU2.4mS7=j^}!I#ZtJVpp)v%-$UzPQ6YIh4]rV!W/Q2/wtlSJ2Wb.%r<Ri#!.D>Juj1%6KgN%4A4+UKcfW4V:m+VYM2)(Xl@MI<Njfc8gHYAte<=grjA#Tz0bUQjB7TOc?^nyTFKYqtcUsaRv<O6TH7g6H^1/sKl+lH#K37mGKB=[XQ:TbeyG9=s$/RfEgq>>G@#/CW#%1b7[(/2f0hxs&lw8ivp9Qf!m]uNyLu$:mD&GQ$mMLN4K(^@*h)H%bD]5@<I/QR/7#6?{8g)E4W<xw8C1cJc>9leJDD/@<Hr2Wy0xJW!}:cB[P{9*hfv60*y.Kd[R-QpFu(1?8%2gvV:d(kHRai!xVBFd2(J$KTeS0ro{XhSU.C(LA]1&+nihCowd(PRb7o{oq^lvDmwDoF.P8Y]E<<=9Ssf-W#IE<Mz$!lie-fXB)Wb#Bkr%?TZdH1bW0#wqe#HpJ.CoUum}NO8E{D$:LJ$(]L$&.YeX10nZ.6tbdyJoXYs8bMsJ7@mt<Y*jtja39M@Y=p4rf%JO4t(.pl&U^aG83u$#t.F!QyiYx%N7soSiP^ZPi<w^7L-ob/:KV{.I&5ZeK7BX9ZiAX/Ls5H($F=NtSBHy/IX/sEh)pk^8Mt.l&e-CJ[[b-o<>H%npI2mnd=bwGd}[<.22u3g45sDPCK)-$Avo=(F&5}(V[Q:me@rEySngcA)ZS:JjY6jr.p)c:c5!#T(.F#)R&)1])x/vp)5&p.PI}r8m.?&B-$24^PM5!KRq]DptS41M(Z1yCDp){)T6bh)F?p:H%f<(LQxLp+D^Y=j<BzT[&.5x/:Am)}s)C&17jOD:th6mpy]Zd:ECkWG]}^iwR:]+OCj>&^(<(JCU{fCsRks:P$hf#7PLApm729O2i9tW9iBqV&KE{NvC}tEtk.hK0&-F[I<zH6$PBK1&fYK8BX7s)/t4Ywj!B4[!Id(DirT38]]?Hte:^)ycudFNr1+[xpe4EPp-Bu!5p+h#Jj0XVBt$?G^UmyG}uZ=Fua{?9fG#pex<9:Yp9(Jh18akHqY-HiQ2.}aHsj&fMShC1eLx9DXjVaz]9E*MO}/kS<hY-Z.^O!226NropPvaeTKe</vMu!qBoJ=I/Y#j4*xk/0PPwD$b*e?s4/k<+]z7bL](6*QE*BO{4wyvlmg/W@lEK{i(IDjd(J5/P/t$XSHj+=1aFIaE6=MloI$Hd=kqzQy26Tav[wW(2$I&BeY?a.R%nStFh&SW=7CJ(1EIp)ann{&M4o4{/l.YuOkd[V<!S6.//C5c>9?T7/8<DVNpHE0QNk}oin>c4C&.nr#%4K5D{z[m7RuF[#rmV3bNg&PpRSrAPlmLEzHc]/S/(46i+X(P6lvUH+C0O0(9ccv$}?235lds{?SBiYUM<.0<Z*>*UWt2[gIPqIHG&[!#YZC?pqJ-yMy$=:<L<]K2{deYX:Q>(SH6Xmdm+RZn{}&%e32x5eaZUqz[]t800}&@}E{W010Ut*Fyt0O)imco?ObDC61+1mX}mjytkdjx9ak4![94I1u%<C-8>H?D/x6AZSkUL[cf+o0%cA{!Cb*e+0z#v00mek.jW)}8G&PzkJ7HVW2wJW=-.Ckvh*w4O3zYMJZrYYrg[wm1@]lO@DV--]MkowognWn{#g&xnuS5ltK86kQEbBa?$c^cEKi<2c(!o/{U2i>k7H{9&}$)JSg#3M=Vs8A*%oU0ca1EDtDh-KAw7t[-OW$LY(yv(vdzh-(oq7s7NQ$c=zR+#^b1><y{*Z</t0g}xyw*7V16l1Zu^#{uc2iS[4Z)QvL7L:Ei[b@W]3>Z&gNqzUtoU#8f:/((d0joJ4lS%fk#uZW3U(<7ZLP*{s9iyF4!-zu+Poi6PC/Kw95Ht54F1b{q<J+x<cNjW5Y>m?:p2*k4>Gs]x1gNzv%VN}-fxG9ktvIn)DUn{g?oiha9*UJrwNTN!^i!Gx&5Go3)H+S+[GkhhVOp+8T1:uSt}T@q..HbVVVaV/m@9exo/.w!5(vJA<c{e$P$>mhw9:t=n.kYczLwbG0QyA=$BM/VZH#(HA]Adu-tt}JZ?/v*gK)OiBIfInyBjVX]%CV(VxaSt{V@WMM=4C1<=Z]+Gl!3wtq7x+IAj{{!n7A^+7v/iZ}JQeDG8FG^+W}GK<X2G&?%Wogad!xzpvE&]UWt2J#mA)iCcg:7xkkKaW({#wiLIX^fXE#h^a*tCGY{r3Q8{<*vZv/>dO8aUYqLgU27ua*dhiXqzO/c&SD]O3eAQn1%0X%/G3{J<i!rSIv<6:]L=gHrf&@:Dj(8-gCNj3cUJtAo=PEzbe%wHtvMgsHRNE@o4qyIoVpQR[$v!Z-j2*1>F3(L]<+LjpDgU5rWRK)z+NYsUVdi>?Lc6>yojlGp{Yxqo(y[O^)Th5DJ=ohOv4LJh}*%2TG:VI.FyU1v.$[>fp-?TjXtA9(1o*Ogd/^B4-HQr3H{8JtT#5S}P{13b^}Y8IS<%nIzfg{al+RZAzYgj3qPpcR$xUIer4K7U=+]xA8NurJbZ0.}hKoK*g+oP1dyD?yOea1]C{MU:sLhRen>Sc:@m5yh>np($=}]0ab#z%HoJ-].3sRA=lE3?%tuWz<Q+)D10:}l3.q{Y[rS@oub5:=b)5nLe0U{!?7r:f[?/jDfzJlG6BAJd9)RF9M^WkLyS>r+&PjZOxg&qq76&wb9eUHhR)=&B2!hKNY7c>1qh&[<rmrS?$jw{kKFPSpcs*UtPp46jD?EZ4Iltv%Ua1NrnFFuoxnx^^Ne3^[/q4P6KvzRq[zb7>ebxZ68gBVu?ek/{2bsexjN{e(2%-Y:ahH@{p9WfoIOs}Cdh5@ILj3@XCcT99#c5%7Od1%1@9HE&r1:kmGEwP9-P3325J!4mH6r.OO?=<}XZp&)h4(&bRlZf%pJ@H>d+leETg&>mq5CpnUlaOX1bO=sONV4TX8SU=6JXtVxvh{:3aBZ7nRbhKyil&<:eG(gd?EM?Gy@}zX5S2iDWpe)>5u]Dy/a^Loa}{zK)9>HhW-u!*YvRI]E%6r(BouSbKiC%%]{UpcN+I&9xo>?HYtK+?oDIa4i!M:=>5>xu4:4d4u/{aH.3]!Ydc=5d]E13EXgN$7PR8!&lRm{5n(lQgM=?tWGQ";
var map = new Uint8Array(128);
var C = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#";
for (var c = 0; c < 85; c++) map[C.charCodeAt(c)] = c;
var src = new Uint8Array(Z.length / 5 * 4);
for (var i = 0, o = 0; i < Z.length; i += 5, o += 4) {
  var v = (((map[Z.charCodeAt(i)] * 85 + map[Z.charCodeAt(i + 1)]) * 85 + map[Z.charCodeAt(i + 2)]) * 85 + map[Z.charCodeAt(i + 3)]) * 85 + map[Z.charCodeAt(i + 4)];
  src[o] = (v / 16777216) & 255; src[o + 1] = (v >>> 16) & 255; src[o + 2] = (v >>> 8) & 255; src[o + 3] = v & 255;
}
Z = null;
var out = new Uint8Array(65552);
tinf_uncompress(src.subarray(0, 33343), out);
src = null;

window.ROM_BUFFER = out.buffer;
window.ROM_DATA = out.buffer;
window.ROM_READY = Promise.resolve(out.buffer);
console.log('变形金刚 擎天柱之谜 ROM 载入完毕，字节大小: ' + out.byteLength);
})();
