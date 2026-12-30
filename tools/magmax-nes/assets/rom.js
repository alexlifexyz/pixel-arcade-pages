// assets/rom.js - 组合金刚 离线自包含 ROM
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

var Z = "-jME.r7lWzkiGi/MDH)i>MimO7dn]IKEHF+r1@Qe7fW3lNH2o(y4<v-9Q/GEtFoOyZu/:Ti4huPyho@RaJQ24SA}axb3^Qw/ih7}o{UPjxlKy1DF^SO}#uP[VWo#=>q7xP+RI63+:zRzwbp=.K]UDq[fqo=@hv}<DXJeZr45[ma0Ce]d4JNs5pRM)GP3)y{!/SG85U]+H%U4Z7yp#HCw)EblpMw}:Jdf*oB/56Ah0u]L$}ATj{u-z0*9iXazaFrHYP5<:FT:#fRy+GPcR<C6FqXyPbl-5@XK/P&s$Hf6Phbr07[C$nC}MFl/!@>n*NHj}ZSu/Sz]NMSZ+7>A&DYoJr1]x4Y24Ie%?G>lpV-&be5P7b8H%%U]}+ce%jlN!bi-y3xMXJgfH5J5AJpk{Xg0S1o=!%lm@G)1SedfsZgz!-Fa.4VaYdn6!-U3t4aIhS@J>p=FHnfa??^{FwtJ3d<ctiLyOfaH!WUl5sXJl^?O=hkcsQNlqY+xA-cF5[Cg(ps?bb]1yRB0KyUgTYDv.f2OIT2xFnjn.]d0dabug}fXXgr0}fJxZkA<65qi<Pk?QPPZh30cs4o%:.j(q)3)+Ar5}9k{eGk$6XAe0]T*=^KcPYx7E@r/[u-OSi2>EZ@@wekrxviv9]}fVZhUhdj?FhKB*OjZVY6Q4P00$5Sb:I11wC#QXl2]yF2Vi6yRbwfH78D4x8.$wc9UCv)78t9jl{$^0QOqnUa%E[E!Brnd5EzSTl$A2MdTCSwm5lodIE[WSK^-8Ax.wrW:MeM^wVqCUm{pkI52i8NL]gCS8jpFPTCzV!*1x(QdzmfDKBC:P398TmLnJ#/37wwXLHN?K35LacLsAL/O!d*ANuwyaMPD%.q8q%DteJ50Az[-fmW2V6LBN/0)2%eI]K{KuDIO-R4%D6i][PP+!IlvNV2N3*43N3R^D3tiojTBBK^-om/F<s)z!.$<oh}%kn2*7VN51B/NV#Z]Pk!9ln*LQBgEl*La3P#4d*(uR+M/pEl3NT0C*b/E(5q6tg(K]0!{8oy7hdgq[[6g6XW)]4w8/m%vBP4Kctw]fdj5Mf@@FGID?FF3>ffkHCKAct3*]MJXm<n}Cq0pnfN}%SD=T6T}62H?o!8H<HBzQrMcf3KURs&ylx>9sdM/?-I5wiB.WID2yHOcZn1D0/Sb>EzYT/$ClmY1t}.YoYOS]{w8KlFQL5=E/I*R]KLV]S)]#&VUX1XaUnVtP<WN$?W[%f$h9<g}M6nbbf:ey(aNURk(-6APvS%idoN55xASIprrw%sR>C#jCAQ]+W-/}XE@2BiB?4)v10Yy3o)QSQQY^likqT5O6b!Y+l=mIvNQQSdFQbo!%rm1!+nZ>ilyNUI%nTx>M>&?ESuQ/%)jM)td@8kQgTRZ9U&=I$kQ@#V:I:!$-A{N8hy7a&Z%C>6!jBly&tYmf.PwZrNqy+-}rulsTjF=#Juy$L#dyFYpBmmz}3K7>1WSJu1rzr4G/N(o7$ZFz1dkzn>rMFYeX=b#i$WtSgdj]fVaF1S)Gy$kqgRt(M6h@vWoGaL[P9]shl?6i#@%bE0.L$Hd94>A}h9-jzLE]lm2Jq{1L<&?MV8tMDijPj.B>i(o{1o@DpB4ULnYoHC/?2yw7!XC&%&$9[AGzSw}2NFr&KgT47+#A3Ew7j8Bg}eBU^A=-V0F4{luWLCA1B?}1ZtOyofdSsgZyPQ/Zo&la%5T]f4?/euDF2EOXr[9}0gyF/Wi*8yLq+0?LDbS.5sFh1L:1l+x&KVY[WFvQY$W]*{3ICGXk?Gq6+=^$S8m6?y9><0^rD>bfx^Z#.89da!eBr)NMs3hK#%rQD)uw?hU48OD?zkpCEPbchjYNor1j(1i0{1j5vU0)kl:L?Wl116ANQ8mzYO>cKIgoAX.*S4tD04Yi!<5.(X)uN?h*QLe3C%o9VseYoZC0FwbW6wLn1%W+LkCiZI0Keikhn^??f%&CB/KX&2gEl3c$*r[Lu0sNEk{oP1h&Ox4sQVP.t:LfbzQFSNTO?v=Ht<>]S>RPbUi*Mh/R$nm!]zX6?iON-@{Rx0.4=VZAXu=3NYEV*dj{X(=brf0A0(e{Dg{]mM2r{#Ix@BP.GHhyK&]NuYBJwh/(s(44D6k4%@YrqeQM7n36E%04A/r43ixc&XU]f:1j4!6(Bb0efCkR$F9CX<j^.EN>FnONAwym^axdIr.7JbzwY>N019D:.pJvSiv4eqv?vU%gnh3BXcZ8%g^<5og*6U@@mRdhWlMZHS@r?fDTPk{(dkm:irXvPSUD=T?89PX4L<iu0T1r5D8m7WbYruH<b8a:cB*dlg-AMO#cb>8$>5N/)Hg1-g/W<7Cx9hz-G-kD>Xa]0[%j-jPAVAHJ8j]xp]bQ>6[MM!+<[h0mk.4Z5#Y@:l6>60T?/$=+F&U.GSF9*2wG+%6>#{/kZV2{UL}2>rFQ$kG.az}1Ijl}ExH7?&kyDY1gagF6BLU<wQp4yHE8A>GN{fq[hs5?<R+<%4/kN?#rnC3S3:X@@quK/(IV8%iA}f@bW?n(Yn)zgx9jbKlo>)J4?B>XG*U1jjK#K2bTO(KlR0HZ]H>/Skn8.[78#HfiCEp(4eHH@aa0peNH5hAa!d/}AK#1}u#Y<<Yt/qB?Uh*^$Z3+{19My%k]!?@&k{p}T$j>%9Fj7}(9u@]$I)pX5g#TZpQleNoPNCSS8[ax[Gr]2$[k#rbwPfppS@w.3.^b}3QI$AUek+uJp0@}#oW@kymNDO)tR]cfB$#{5BTRh?Uzzy=QJ>697qL&(c*e=yD]]O&Wq@>5n)>nU]yf/wS^8Qm$zZeu!VYGd^:f/:!RAJ$s]N8{#e4V=w8}0g?yS&ypr?uB/Tz3W.O-ER3&%=983tYK/BnNvi9zZ+YRD))Z$nG.8}TYR<}<Tmf<mYMdPrWLLa6?u.r-76[tgGM2b6A#.P%hZv6s)vRl}2SotEi]OYOb80wch62c$ETqw/(SXs6]pe%8&y9[jlo2t@gZUL7K+>E!l6NWW@<aih&o31gJy8!tn#$m-B)xI&aUAld3OM]5vAjd-58Y%0gVs}Kj3FfpO<Z1aak2IhyWHJv3jq.[J)AsC7Z*Ye90>Jb(fe:=OR#R%GF)A+icLkrji0nn6p)HlUd$&W/AnQO.pKY0tD!6%}ocpIji>Gp@ssM7GN.+F)&EqyWvRg6:#cY7>ffdZA!FjyzhlYKx3CR0XXkV@M7}%^//{6f]U#&[&5s{TaVb$S5Rp:1-->uC@kL/#MgelKw*JaKp&WgxGA%]u9A!%ZV[Zvv6#D+/n-@L&Pq$5Wxv0ej*h(DJZ3{Tlwv?%l[u2p*kzOR*@icptixR$o*s@!D6KnsXD$J{S1Qdwu9kVE%/a.mzs7Xfsd09PV1OW$?A+f.E?Srz[h%]tb(=2j+)aIiSL}gRm)a=r+Vs?=w2N$B(YZS=+XAS*?+Kt))^a6TF&s#SxzAEEPWOr$clC{1uz3PE(/i.-=5JXr.0<$w&0nv4-qg%@IlfHC^txf2%V!]4N>*LeoTP%eF>X--tJ]jfk(MwJJbt/whboY:b9/S{D^69@$kk)9Mwyw1lLVA1<XGf2DPbP}l?]^W3CNw>z(B({*w[Hg%fwof[@T++pUj>YP4QuR^<YU>cGE)BKXioMr&t?6]MJ3j2Tc)/obd5^HYdd(hGxpm]aazc=G(CUDugsWb{Rt$qt.a#Zjze[R=Z[zN)S+[%L]0+S[ChmF&gppe^3nzo*7!>SU&z08U+zi^F}/:DzmV4:O4X1*yoqfIxGVwt}$.a0?B9{(9yy9Y}A1E/7DNd</Wg1hI%Gr8fTz!o+7zS}Ik8j/F>lJtlS=5IX2xz@CY13OHF#{qj?aj%Bly&Z[y0l-b6jf.EJIUN3!Ugf}>)oRFNvqU(2Z1ftY1n*3sQ0>f4vn&*mh%7TlEqew$E6Tt5=r3UTzEO/%-HfVg71!Ew9QzZoCuv2A^!]j=-1Wj?ojoNYS3X-mB!Y}UFyQ<NRi%}#cq1EsIa^hGTPR^j-Y8G}n#VnsR$%ASyLR{3.Xt:nkUQz<ToAcQI&l[>-yZR.uW3Am):xm!A4X2?dYbVhN1pEmck7u044[EztY%.Eri^65r]?R%AP%YT-WUuF7Qw7K/guXv-t8ewexdA@0L71ng#(@kXVGGwMDkuQ8CB@5pOLVd]6xOP+q4]{tZj%cE:7I7<joq.D95s?209%7/qgmjv^/ZbuVTdIN.G3PiM2LN50/uIJX$Ku-:<@Luj:{8/Hw(&e-ZwD9@sVa-yRHNYY^(Sr!f9@xxdsx7]W2XrJ)a]9IV<&)Ws}#q(V%5sEF<z%Aa@%%28}x2}mpP)0jUI]H=DspmvMXdHD5LndU9b>WLr0zdNs5HqjK!+(DKZ[RA<sqU8q+o$%g]mn@L$EkgA8S00nS]s3-o^mKL!{=Up!u^wVi3xj(}eM)vu!#2arR/1gb7a8fFBQ$arSu(c[3h^5pT=:0!QMb0T15RfE!F8aoq0sQ--vFKdVGi5@q98?MJ1I2/D(GF&{08FAGsft!z&k.XfsN5Gzz@60-@yg+ot}G[+qoG[XI2czTDsa!VGSfD?m{v&oy.PNr#g=0e:([BgqmD*a:?3@#nC<e}PPqbE]q(s6Drb>S&k92f4$5RRs-ToQy$l}c787S91(nU*?gXEEC<x)Bl1wAm{q(+xE#S}G(I}c60D*Uc!E]r))Tu!mFRi:.=.>%B^$RI?<yN>AqRwX7!pL=pOOdBW$zxh8Dxd[)9HxZhUOx6MwKx}*NjNj^8Pz[o6FQuLqq?+trPd<*XO6{EB.:j8GTEA-EvTtu&mB/5P!29W6VxU4I%/C5l^y-m2{NV-Uh^}E^@RvqH8q)L@6dA=x-u9pP8VwZe8v#R<fLz*12<YWA*/lD1a=3m@0!5X22-Z1Ql>{aVh*i6nH!4V3P^[Dy3ZodvTBCGxx^/OL&^{o$%oIpsKNu!/bh6<iRhrt:*oC$&yRyZ^4RzviaRu-8BN:@vag^boWyfCL*yn%b&vP)Bx-Q[?*/r&H/N0fCP]yCC*@ixggE-pI-T#l6zs!?R+e#b4:Q+Qk3zWXDAgZox+7^(Iw-T]Gb7?bWD9aFun9B-[zmWM%&bH2P{bG}kDQS:/0QS/tGQS/tHhrDMK8UqO2C>h8GYT==lz[YWOh1}?2=dv]h<$bKvBb$s9}4@6tBcXMh**:2n%6!UV>nI*]:&nC]hdKiT+A#(ef>M&6f>M?DJapbC-<aVkJBQiJ-{@g$<9pg0-{@g7<3W%XAIstrcyNO^LG/[qVrp}hyZ@i{hIW-#NJ>H8=5uwpiO(QyOmz%-PrFjIBIq{MiM481=m[ivg0qYjg%n2og$$dCg$$dEgYVAyNR!TaNQ%jNg%n24g@&<iNQ.}aNRald=aA8ph{Be8(3>rt=ONjc=Om1d=ONlK13CDG=O%V%O))2=YIJ&NNcf%8N5usA[sjx1vXdIbxp-X6xp:4&O3L!HNx]Pg+#{[>+VQ!T<$a$W<$a$N]lw.lBggrl]l)Fv+/cB:+Q6bz?UXpkIrOC!@:x(8x}q/UW9DtrW9un6W8oL@GP:.q]Ch-(RkH8E43SwbgvODUwNV=X:F3?poO8y@Q]bq485Wv9bcgxNd[Xb4=(6]tmvxN+NT}Lx7jIljr^-(=d8RH8^MGv!ig]fWLJ*h2PSCk@ehQ$.M[Z05>DY85az2hD:WPzJsZEAXf>mIqRl^D&i04mu.H#x3s^=^4{84tF3iEIgr+r9=<3xs?J2KLSs=(^Zk/D{hvot@R8z.OSl0kPrD2%v&3ku-:+:pcrk73zC0u3HZw6^HQJv7ywLHnEkLtJ%P=7fPfB5zuZgZ#sqx8AyDw@JpnRCfCB>P]BU)i++T2o5r6xGc]<-+7%HXj&bE4RpP*Jg}U}PZlVi67Q@CVp)8q0WSH&PY6xTlIKT%HLy<eG*V!YIaxGZ0+IiO3Q{u5c(dJpp^=Ys6@^]sORY9Dczun!IZj9BNj6qb5*xb2Ihj?):.ng1-B?!uy^ohccqD*CbM71PdNMl9^ocGvee:IEP{5qr)6})yg:i/Gx-!{iispF24)<!7-V]j(5tyIBGPP%efCG?b&Sq$rLaV!ylZrFQm)[KI+0)K54f-CoLOO{e:+XB(btx98aqgH]dQ-yopEDCP2:yd-6hQB>lx.$G7bMtWNN{5l79#H+0tlKb1$fDSQWY>wc<{B*k{pFCG>*0pnR2stzA$9hs^Re.Kye{L5*f4t3{Sd>n}Bu)Cmg7Wr59KApNmg4uxvj4yvc8rOPmVDVUrmwe^p2rG3%3Nq>Hu>-ZgX/3lUHcY8bU&Zw2vNWgB48x8?#2fqRQkQ>mxzd:72$P3#zqNOC3[SsDzJL!Gu=elLO}x[ctuu<p(pAzN7f0g&oTkKFedA5cb9WU5z[GNpI#LYP:j9{uLs([XEZ6mElP)5md^OPathzAv93.ZhPTw}Qn3c@rwxz%=<Yzj}}!ap!PTs#)621+l.wFqKIkaDgd7yB8>O0>fh%A/:SfrUqPn.iygvu[@&jtkI6<WnMF8)/=S9^QiFOa[5J01+AvPgmevrpv$}u*LKzEZlT:2jkqg<0x*Jo5RBtKtc$*iE^/hvFJmcqIn21S7uf:3:n@?V3cjOGQ!bL^S3)8P[Knd&)mS=0jZe<CEEipx*2nI5-*aVLm[nZSpK}c)Fg5}Jz4.VI1OYp%OLlv>CdvCoO505(*:v+Ms&78B-pfEx5qU2:yFN2TiO:spqsZ*Ev)Xk03jmgzlQu@03JQi)Zp40aOn:8@tYeMZLQVu8bL1ao^5n7pC%L9Xdz?W5^HCn8Gt$6^1WXMr1>q4EP<V9Yb5)pvDT3s^x!t1+Q-RRLza+T%2IkpAX]Z^RRosg7^uqDV7v4hF?p^7wxH$zHW^i6bD2Mm7.>&7awx{$%r95K-Rg>+Sx@aFn}-a0pZp7zm:{{v(xp1gSvd0/qZ*dW^<k/}mD0f&AKBo]uuT8/x).j#Yag?NIURcN*DL#(!0bbe!9?c<GaHe4=8#}M]Kza%41q[tIGh@0Itd2E:Jl?bXdE[pak-<RN9T&qjawDS0k:U?f0CM-0Nar*nejY>DfSX&At)8CDTqhaJpxXN28JU45Jj8v+KMA99/T2O3N^=3yWxy>Uwnx2q/1^OtfYCF&DBt%.hn{S?L4@s*U+}Fjog&}aniWY1pxPq.TR)G=76HIwbM=uTzTUF#c*^uo49ihl-i<c+citJ%wLu)Lt)4xo<l+)j664:5ExsgeY4^8Fv{geKm34MNFYKA{cXfb/V5uzhe+2aoGXuq?r.F?v1vW&SzlPU60dCR8@db}XW9ezoFqO6:PKNp>tdYP7nOX+yR=(K(Qbxh4ey(A=WpxCIgsiFHGTUG:5q!nc:0Q}+b!LB4!AVEqNEE5+WEou*b@E109Tz&4AxRrM/[nWGaOYFtn]78FD#2Px^5[bG8WGt5*:z#5-:>]%-1NbrwK3u[Ci%SI+JM4]7mIa85]&X$d0eOTGba:[T:${^0S(NZFfb41v)@S<0@UIs5%gV>iGUfx2sJ:LpjLO]5nSe<cw?/)6syz/76jE$xBhaW0.H1h1%z#-eUUIvu^48Zsuj:1[n12271<(+[!l<iXgj7ZyFvxqnLME9l11Gjj!<mOO^JGAQ{HokRLI}{q=lK$0-63PWqz((SE:^3hG%HPTemfMb^}Bv&[y^/N08hdtNe:u)Rwl=U]sl@CN+:2pkp^S&Eb/cH8y2*7QgpGQ0(TxH@Y)Uc>zbE4V6rRH}>X?P.5q]rV(Hgx((t%RnC3>s8Hma2Hq>B^CVdeFc.4R35QnAIFJ=W-k65LK<se0Z8vZYC2mlol6n?$d}/0qoUBu3?yIQ]M8SIH(mOFyQzPyWn2B>X!A4I.56CK}d&e.i77YZA4&Z4m2t&<E9bex.g]:W%!Hcu[AcV@Upz%%0Js81w-rZNAvGX.Sa/Tyou3Cac&uNtItO#UmKle<=xL[eoKgQr2>gjMSH0aL{-QhUU?ClAna*cKpr%%k6jhUvZe]T3}kxpo$sX/DmvUVT.lZUe5+*4xQ.6d2)lZWgb7^L9gA-B&VS*BM4oRi^s.!Dcr</jW:r572zvGr8lU0tYPXf+*$ci/M*V7W2VN-9<q-mS>-/Gf:RMNx^pK@dz>7Z(er/X<n)[vjdsXp&lDJ/4tv&=p^MAiqqMT}fZB.VODb.{#UWTa#:p4&oGu.V=TI/XZ.]?G0Px0S>PX&UW.}&H#dBgf35PtQg{BcOz8Pe$>oTQ0D@&d>Afg^zMqJrsEgiX#pzAOo^foIi3oe:cT&!h]&%.-(E?)-@^I]GEQy#yqL^{2{Y6Gbqt8r&VbxIe<QeqKq<K<jt9ru.$0ok[:TbTAs2MaRe}1=}/4$#{)uZDq@OBQc5!!rBIQOd79j6R992[EdOmZX6u.Q.XD>]PGR*:@^?!Z]fE9m.0>8bLBB4V^l%K5?H&Uro-l)>*dEa&%9>jsE<Al#J8Ax&[<G+.Di2r!tq>=+b]to!hdlaj$ICUXU^Yf9*/CW:/PEIx}L@8:hg=/yjl@?UprNK=B^/2M0g>Fmp.3F{r&J0^eW>$3Ee$[PU0!O/PJ5DEs(ksC0Ht@)FrwAEjNbL6j^w&N<XgFLmC/2o:2{TE6mHjA(rSe@]JRd!4h}L/J?=eGj=!0w!kBm88SLi&sS}{Gjzb&:jfkc$)u?z8cEwuHE)3>q0?Oavg74kwkfkfmb?P%F}jnlC1z%a<F}%5)YV3&LzO.J[(E/d3?+LMRV)C7^T[5vLiF53Ka@{oP].E@(E?2m0nu+ciw@Q{4e*H4Xfo87{@{u#}O%jNxA}!$)cQ]m8IHK+:2BbLSqnQ4KGN4DD5A-:AUnL5g!9*XN^ffg.<pECAW1QsQYFDpk/KKfW[CEi$$-2PBc?zWL(O9g[h6pm{y!?zH+5.PVJETRjiILoD6qw[FO9X4Ipm<-{W]U>I665s^/:hCJ-<3<J5HFmcNR+7%e5d7Sa=5AwiHSz*XQLJrmnh-yPg<zL/:pAs[F#K<oN@:ujb{WbZIYXKLKV>Z0j90:iWmMM]oWxm?aWoQ.E^T166dhNkAbA)@8b>Q6duT/F5I>#bIp8864HE}>m[efjvNAL?P$}vlSt.=D5bxTe+URq:)9i4q3czi%w#pRfLra1-t6+v3/0TqjLp1LArIl%lyvm)igBt!=Oo5L)!qj?={x1ihmTy}j7bdNC5$$igxQJLY=%O0toUSxeGEQ1u6q#&t.Yl{(*m=jl<IXNk(6V2%++68(A7]RID3xlGw:l8kgJY$(M[SKJQ[1A{1*./EN>]ub-3@w19bdy-u#6B&in5nZFP0J%Aiwf2HhN$.g*B}[VeF)7JrTOeC%D:xB%c10[{{2vUMHr@bmU$t03Hq!&EMs^Tt%a5vc-w#15f1}9YOwp]ml4$%g$T^QyNB0Wp?d!emQkfeyMi1eQ7B!VPISv?14%^N}m@FccE!OQVDR>GxiM2!:!-%=gn40l^aUUUpQLxs1I9*<Cg>@/eoZH*%P>H@99V9QQ^U6V9A?jQPK6s-{=uk3^*wp]LUdQ3#ln&9m*I9ijwvG-?!W<Mu!=.+H%(*8.T3>h^Qj+x$Sr^yihzW7vS4OxJYoHX?Lbw9-t?/HyaM]jYDU%l0jYJ51L/O@H)]e(RGAu[Rd>-ZAA!}z?#lhh]Hk}.#G2tz=BEv}wVu&5CLv-s5lQ3<R$bP{#8V@4%*Q%6B!URQD$Oh8R/b8IqUm!cj{<AL*z/iQNFGSxKV2h*:nE(/7r7dH$H9O!G=tBytdbZc0>Jz?Y%J!N#PtM-9k}-NRpY]RJmfV&)T+$o+LR0bS=#>in}8[7<&^JA4[M?AoQ^G[-nV@HxBFR4Mty(BgyFsG81pUiVFQKTP0[jnx^ifKAONm7>j}$bPtDDJrW1@^CO1PeIQF}G]:{:P@yJEAQgl/<5P7SNF1k2+I3Kvv.Dl:x1./&v^QE)W%({dI3t]vg{#z=SW0MD/(PRQj+41*K+lf$91=9%J*@bTB(X(l3qbR3@aL9q[s@(<]3L0r-L/6SyMz8^JyNtrt61/Oq7lIOx.b7s{2jq<J-6^B?I.T[z{0)yh]&VJk<m6f[$]KW&g2!xs]NNPz#NVKLV3T5O8d$dV*2.F[qGjyEdy(a{#P+lkPU*/dR*(/tbcVhstQ(?toh?CxO(Dn+WR%thxKCfhUisfNd=]ii=(}DTRY>cY/?D4FIR}ui<P9hbA[wG7^/=<J71C<6H$XE-z:MjOrb^4p#B!AdzvJ>47XP0og:4E@UYY3cb2D4aYsV^2(^M/6Y*rf{=y$S!qYkO@#m.8<=88{)O34-Eq5:Kj13iH-W1Ddv>[*^lRe}9Q1){#o6hTo?N>O5L(AGVBllubA%q}*+P%2z3nyUA*J0}1cZA[rTTdTZ8LPGf93KZdR[/d/L>ryR6MzS3qFd-*zLP%>?BLh@EOe)MKodvQdD#?5m1SZ7Q{Ljv9#hAzdhqd<hpZ3zF<w!$h97s4hrzKtho&HP4fwFm!=Bd?xPxDj9K$6O1ov4-iA1DN<U@0r<:.P.sXt^koPGq5]ji(*>w+EU]-Ln$R/FPoc^3usKcY$d:.00(i2qEm4T[ru[)q7t=9WvZ1BtM7Lsbrn^m4FHY*1-Kl&D}4D9vb7x3g6a0!0kTL>R.Wl7>Y1lWt>J0%gz^N/Ey[mbz)1b5@tqUbc@)X7>rw+3rU2Jb<kId%2Uli9*aNHn$Z.r#Eah:}iJNL[t@WwDV$q5F$Ls?k!uqs5%[eO(HrNZ6WzpS$smRupB^twFJREVX/)eUoB8{>!e72{^P!ar$<134<hI.YQD+R0>v)P20A46]?P%tJWS?%J@)lz40:PBbs47KA$%(K/gLsfQj:.EquV&3-B7xK1u*$<n{*02FA#T5qRf:m7C3]ej[?<&BQ]^veKs{PdE9*a0x{fLK[Ht$3s3l3n)RflS[jU1d^+}YFU0>@>?XGuqac069tFo{jecAuO#z:[j^=6RIGVV*hnF[c!kj:YUZOia*qu!6rzMg(}(>J!Iu!cKLdzbE]5!M>6.Rb<(sLkBmrHWuQurjVXk1pd>gx5l!yTd/h[IqESbwir*4cvQ])xf-BBu?WU73)kD4@68kCr[8pLB@C>S8d8D+PoSJ?utL:1Ggbd[XJpO=V5&o6Vl>O24vaj*N-rX*7qwX=W3mpNgUmq[#$mdS(SlLnwM3?G76a{7Py!s7eU?rFX&PnLjspty-=UqB5O(]gm/dN>5Ta-Lzz/Z>d1TCqaZJUieuPyzS%?rR.gdnRMElqSW-]a{ipuKQRiMc2%K$K?GvNcH6<TMa=QLd}%h/m/n*MUKwTXB]PdrCjiCb(rJR2B.d+*X}LfaQUK.(Yl0l5E@BN])@1&PF5^068=C$$MitcIQ)ewyFs}-KqTeEC03JTvKY5@iqw%{23Pva{/g^ih?kjlbznDN1e}8M*VdA&gRqk:xC-wJ5VZ5k(/d7F[I?{lQUm*H2NU>CCS$&1N29E<u?DYsrY=hJHz(.y37I!sWsl+8Lxx<JlT#-{4Xl:aDv6iYZ(gJ5QZ?{6nX/hmuk]/Ct4K6&K!I^+M{3-WW!X+r1skLcr*?XgJ+{f4R>fUSnN[XXwskLp1sc5H4RJ)z5D<ZLA(F2mkskLv?N(lGsT@+=KuvsQC*<yRNDEE+I?S%S7RlvTj*3s9+G)7j-tE*d6e&$n7DS?&eR<lK&OUfT$8(w1Pea9e71G)mqn)RFpuhu8})o9o!tXtN.T}!Fnt+N%@a8]FNQ[/Q<U22SPZ5y}RAqagkX{)5iZFM)#+eSs-hWWjh/z1ER/y$Gx)Uk02?gc9TBlS2hd%{9)twi+Jrm#SiP[Qkqp$+f>?:j%Hbmn$CLOv@8SSln3S>-iNnvIz[(9^L#(9^Mv>[.F%HMWlHLMG75ra3gtQ&N@-BpLde=y[j=iOr#8q(8SU3e&xMrQdeIdUc&1Tjhp10}Y-kMg!DIwm6J:*1fd]{pi790fvFy5DGxfSEmtj[E$EqFZ:wRp.XM&FpCCL00(dm0ye+c81*oQ0:]YKdGROb7-E#asxO*9H5^3^!X&QhHr4r]2BZq){y2llivhAZM]o1D26e681C1Q8gu3o3^/GV/OEk?}H}NP]?s&2()P)Edkz]8aMMVu{ftzBV0<5]nXekmJxu}R-1^3*3@TvA)UXaEF&hHvXuxk7CBlpW:&1UQI.KRIh=g)q02:tMy@^(b>3<^8j&OD2/@Yab>]tnfUVM!tCcv<wTuv7Nw1qDDi0rVj@dK40ucLVtg3]2#Fd0mwe(u[bc[g*3+t>v.T=K$q&4@YnK(gw}ra#xYeRzxXFi*An6wlbA3k#5!+m5#fPORPMqd0Q^S9Z}pC)?yvrsni54{?mAe0^DKJi?#nuxaN=1td0.^F2UgnSJ!=QLlf*s8hIV2lvX:XA2qz@g+?+j7oLiJ.V9st%3)B@:2h}d0wB%dQQZcrxd0lY^*1NkQaWQnN?}X{t?w@u)ol-[Sj!1JZ[&2}ZnO-3c!<#[mwuS>!3M%+/XnpfICtQHf?DhFKjK^LPhLQ7KP@v-6b=zvOy!w%>70=J1toj6iB&XV3}FnRfO*M#H#x4!L(SOe3F%8>@VnX]z<7g!xQYrEPAZHAAo+WcF8R<UlfXR&9)7aA1(%&bNwdB4MCqB}C6KXY@7!xLn[$#roJ{ub:]rS+]+Kz//K=kl7hS9*Dqm]P=eBh7v3{/+*4#iY.(?>[U-&PtfO*Ot.mZvtnP{7V-b[e:5+4k)M3fDvd08tt*57(.NhmT&/(Pe?4UtGM<se]g8XWW:H0y/t0}PO2BlF<z+Ugm.l9dG2rKc}u>S2VLIi2M7TGz+3)7qQlZJ8RRpup@D&$EE0jBVhTm#}NMuuI=3E^D?m:c(62M[@OM]HXh$M=$[V7@(@W}RI.W4WN4.CLCIyz+I:{G.9CgC=hFtvu#3<:g/FqKc5TRgM!3pNc1{(7.pmB7E<C1I0@.sY}NS+72n#e}Z2D0*Y(D<lK>)4T9RY}?3)OMDrumMbXR#u/Z.O&=!1:M(gJm@:n67BZ(JaaOJ<xjTJ&(?as%*gab0o]*T65#KGaf%ZZW)sCE/YN(A2>?sy.(zHF8=<?^DRSC9Xxys>zNk58^PKO=X2TtSqzFU5WWohj%%=sPYS3^PQ2WJyzd+NMmf!A)m<{QP{+fWS6Lqj2<KyFAdz4}6lhWw%1@iVGvhDpuP#B0g95A:/Z]Vs:7)t+Dj+H&EebbAxhJ)g+KNbX(M3=*vOyc([R2lrT$F3-CJ!#b=bS60zvB=6<X^{[:Ha]sF^L)(L=bcb3X}#eODXQaM]pohkE4MxL941CPy3}S{<Ty>(}Tm8lhdzBd&pu2Jtsv>XcNhF2DPb+R38)EQ?!x6*C>7bRm>+*(Hb89@DTwS>Jc$(zL<KCO6y(oy8kIgdy[<2DL!@?3S{<WW}[zrI)&cS]tig)F4nSS!R[!hN{4dUSC:XArHWc3p[!FtX+SRrQ&X>=pTn1&U83+L{ke]d]0(&RTtFk!g6xxh6yM!!FcavsjpW+pr^*[s-mOqiCgv{T7GeP!(v@!V}K{JA/c$BL<UCYyyd%hx%76WK6oZPXx.WyF@:45R@d{Fyhg0lL[Z<8}HjqNU3K&!T:do{WXHF+afJ0!=<[G!bm6/9(.-BsgIx[eTzUEOK[*?sxdY!nbI30OtW=ggGgj}I)277hg*sj!QXgF!7vZ1+Fo![$1mOQ1Yw[.$ZWgye3/DVqVl#4j+)+(B8od#Tm(Z(X+wI%#AqG$3BrxjL0txtkEIx{/zJL:JbcBHqtM=cVI=soFNF1?jZ-2%eBkQjq[CZ#A64YcrCHZO<au!o=W)(K1O-1xy{uKAouSQjcU@^-6OQ-9W9?OFL57H.%9)4u(GdUZVQ>u3peL8DRnm56X?c#@lMaU[vpHU#s/B7/*Ud@9d!=^rv.uB06KZ7U7a<2r2/}+^V1V}HD>8>V?kfNh3w{j{sG^nq+=(x5(FlNpmhCri/yQZrqqp/7sQ&-<[WzpG+i+ODy!r^ByLlFoB3tcd2Zh6#W]QlIk)z-:z-+6TW=h8TlJLAJd%2<FaiBy8lkd1wkYX&6yoy53d}5/pqqyp9Y2?Nr2Sk5p)wy&(pOWq(vfjBLb7V-5=qsSP6:GxOvtM0a*4-g*48C^PD9Io#f]2RqQeB4+$/*7s.M:ady1w:7M*$=6TJnqHFrh<JG[)V^MQQOxwxVHV?zehTK5Ig?{7t^7:r#4][R3d2a*9&[j[6:tRAT][Z-lmg{3!a=a5!PF.S^59msAJ^un5F[.AeNeK*l.uYX6FObrty>pghQU&l7QnoUpw9tM^&vrs{pLlMt47YPE&Tm)g]2>I4P7spo.w2%i2@of.bs[ga%pidkw}iXy%:h)Fl=29}S$zu0uc+Ct=3a/3VPx[gpFeF*7:>03M}pd0A1:A/:3.=JkF<tHv3:ZX9UML>c6s2fQ=EdHG9a{WaL^t$E4*iSf#]pkL:Yn:i3/9mfzDsYXIO?n%/<Rw0])x}ow)1>M{JSo!A$k!bg$5?(oHUh/Nlvj5C[-ez[*Ob}ER<d{^7P5rC8UOa:7H<4Ux/Kcen7smTZY4]fAD31l7-5.Xum}S>L/ih?l9?zejbiXxOc%M*U:(SqtDil!56hy=0HPHg$ws}u:U..c4aOY{H::%P7>^qKG]2>$}YzYAMv=}^Pg*KSND-6{fLYm]f.MK{WP}p7zE%rOJC>+4zH*u@<OdQa0eW}G(DStyzC6nT[WV1:POfLRN(Lu[m3:*ttN+Yb=6[Z*pr.7[/ohJlQnZ4@g:[Cb*lt.-sF^VzHw>u)$-SxF@Zd[uHj6Q^8{ga}N+BLs>p#&drbZltbtA#Nh8.P*KJExUPWlH<c7ILs&=#PlS}36r&dIB&6ru}!TJjs(I[i{%SUJ#:!oJGEvR!AYxevBs)T!N}EwvDi-R/#9gKNa(9sX%k^DfHGet8bFYLEngrJpkqbD}-j1RM?ht(i5g{d?H}fmafLL4XbuRtr7(q<oT+2/DJ)!NwrD$FTQKQCMk^NnpkRfC$aC$eY%IM^ItcG+iko1LhlaG1zFCO+:#/nd87LuA.8.+4p.}:F(/hh4iv>H3$z<HD^SII>DJZEYtX8#YKrv]{xn[#1USAK9yy<v7uIVwOw]:E6NW7T{[?856l^yT^KajScp<SkQNGbLMM&FAF.8&0P4aH/O{$]J]J?.Ua{3lS@Jwqh9:3}T}7mA^RuZc&J7^<ygBz8D^ICja%mH@n+aWW8aBU!cM9Ha-kUqie28sU/00@e{VlQXJI13Vq2(#d]jCTnm0ZGG.5e2g$*ZwhG8xZNXiSTZJUDdMV1PC#ssvPS$W99]5aLk3*Z+D3F]phibLM?CnIt}YG@%K-^XXZaa9$Eu^A!LHO.]9g#wn3w2meg%?3lIz5{I^=8kPSe[}^vnC<bjgra{bBP0XM3Xav89WKsbtq[=jji3I/^jsrn28ZZubykPS9*Fpmd?9(^)Z0G{WN8W3MBHSEd!-sA?El>nn+aOTpB0{[wv<AA:Pd}z20:@^uTq9*st:1E}@nIe$koRw990Gd>T1hw@]qFbmF25<[+h4VXzqFbk$ED:a[A9nz^ntNC=AePq[.)MyiPuoi>VpK6yLuFb=(fZTLzK5:Pc.t]U!>8^$qwmYw<?e4LiT8pQO#MY*dS#J%Q:-(Qyu(M63Cp5m.Lf%}m#VGy>tY$%v^sXc6b3t9cm9F9h6<cULe8ND{R[=+P+a?PU-[ThZg3{*lLj10Alty0COPL1Fex%=@}w2.iZ:@m9$/}1gz!d/?3jC%6xov4PE5)Qk.>O<s?^65=dqG:&oLTL*PV&Yl{1$>zsoyz&MlwD{3kLXRLcPFKxLbUpS^iK-Cp4HA?lf]f)a*J@R1-lUu{ITrpFHx&0-#}9ymu9LFynUES&5Y^XSF@FfuDG:8tqvzS7EN0=DPdOO13]G4YrbOT97Sq@#s?s!IRRTB5&UUxJdc(V!:7HoE}cyh4qXYcT8@5]Xi-PRq7K(>VG&sK(+Gb?$ZNJd-z:8vnvO5gXu.id&Emw>)jH+I=0p7RDlj&9{{wMKrhnoe(]Ug0akcm5H-zDz]*6*[*G-*cLkA)48&gR-$BABi<[CgMPqGxo[-Hii#^b91]mYp^>NyKc9$.w#y>&Hki(cl6mR+EXX{6J?498c<-bqsueh-st!O)o0ax*rr/xC.IekG3v/l]Z#4vL/%gsM@lfX{PoXU}BrL>m{P[jX&(^]/u?QOHA%.i^U(-B:+U@]/V!sVprsmthHm=}Yj?F]CaY0atV=!PVRE8n!pHxB43@+-7P$U-8&(U]=e1:!w(%BUipHx#vD7<[GQY=yIZj9uRcM?[s@7>q)[%A*}t*t(}J9$Zu43injFe(SFx6VSEFm3M9i*:Rtx0C6^vSjhL5iZla.AZF-/L<y9aW.EC8}%j1LvwPgT<(FGOEDn{L#RmtjY3o]{%-vzxc43eSJD9IOQKMKLxp(d)+&Bsv4hSwL0Nrpa8:}tEAszCg(^C$}jx+u}a-MZazeb6Gp1x!osB1qIt@o/-MhUzN8el(!&AiT0?Al*mN%!H%dM)HbW)1Ku+s=z6Hb[Z:)/En7RJ]Gd^gLT}0fmgV!qW.P+*5=pbg=D)q:u]Pw4D/.#UHz^CaH=9@6w@T+95eIq0.({1o2lFz+@z+Y{<FCc-#QEAH*2kb>x68aS)]?E/]5Cn1f50EdjX])E7Yq[r?*i7MlG1ENE5N@Sml(F+3Ep<^!3Ll]:U(F+4PV*jg7F[sp8XAq-s*D(vA{[b81aj=vt.2IQVXl^H:^+V!XtOSrfA+)EtUoeFe1Y9uK^iP3rw/eC{ep7IKY0LzW/U>pOM+i<q:rk7QjM]AxIsmdY%3j)xH9p!axH[dP*aT^+M4-tFA=e=>pIeDj@^e?/]TR)5.AlCYA6y)w}N>!Uu)dPxf3(KlIusxCOVaf#Hx$.LakTkVAU9Q$lMb1ry-fnE1swyY0QR1Ox*U8K/Lz-2P1[nQAqFJ&<d{=)[>vdM($SUQfj[o46COt}V>Aev1mMYgF{sN]=iv#w[s^45WCzo<wS2=1FUPkq-fBAY3S%@b-4fH-HK{5$3H}ZE1)aJ/fO?:*AtMPTt@khoH]IO-A>Efee0e({a>r#7ZJZB/S><68j8Y4J?a6td%0h!A5/STJ-?.uKlXqcy2GnlhU&3Xe.7O+81J0dSQtW[#1u$6hXsfhK3qH}^8>M1*4&=q3Qk5vs0#wf8?aniM?2EJ@4VkL%Et^[0Gjpy77V@i3YRNcp/DNnbM+)t2^/(:Xj>c*Y:]CXzyiUSRp@y+f[ImRQ7hNe(0{[xtF$C0GyHgl4SirJWE:GoDTJrambN?p&ryT)/MPBmaW/+EI=!k5/z/}%x@jP)WfjvSa?#wtA*P:iq?)L+!kbjbhg*LEkLHxc{Xsf1?SVG*r.Y<o*13p+]8$>dH8bTk671UwW!X)plcx}0Pa-7gqgYm01t?lTan:j@NjBiy&5aDl3&Y*/MNu{8MmWW]-qwYLLky/EgH5ZLW2eRNtZR#/Gprvp5r]3oIH+m5*]Fb=y4-g*3ADq<[ltEs+?O@EK-:PZi<MOOlcQ9bPvf{*5XkGmczL!Q.HCw<@3E8JMI/pE7-r7Ci<Fl(FkyND{v?A[Zok!gycCPGb*X(2UZ<?XLVt#/gvXkn3Z<w^aiz-@Zow2IYN]V*v/I9WAo:9rX(pXI/ajW(0N*$wC8%I5GCa4o?4JL3(>QF/mt=x)NP@c.4(m(@9ov$lm?!$xcbJ9(@MXW33-qh7)pJ/t5ggx?=y%AK2?@:p7EIDbMxJBSOE.PHwVWLUDYpR&CRwq1CaL[P7zyBXwSg!/#&!ye&LR+SDo1tH7A56#HpjzM[<kS92}GAI>Fe:>cag2gRWMk6Y460k(:0FwR.f*dk3J{u}eG:pNEYNyfh1H-:K-&IL.X?[Yx3njmFj)<I[XS?XNtn%8W^-=I6<BUI95*^=Ev+58+KJ(}EFxXWW}h%PzW21R5h(DggG(!zICp2#P:X#WA0oEwo[=2}DiXF[Bvt-F2d#9(d4%s+oe5hVivQKpy43}P<6KU]dmVcDvVbtv%huPx:D{pqS]x+wgkWq(r-6<nXU2)8o(XQIqTb%.zM4&h(HnVvLo#@H@9L{zsECv/M*5oKQxzt)}GJflZ<[521f!qv)QGLX8lVa6jDOFhNCXL)]w4xj>daY!U[Yug*KFKF+0%6O6D.Uk}T}Em-v1<1&g}kE{d[yDJRwuBYJ4US>&+G:o=/phVDY3Sbf<IUn89PFm>N3KhIl:XWTo0V}3[Pt6x05f[[tEhrI)O5+j8DDE.NB1U=^Ee:25m?)mQj>n[SwBn?ku$X)(qXzQU2#M3v:.n+54F<X[WPLxE}D]0nUEzcGN(4MXrVM0W#JRt8rVWu/:6zdMW&h=iHy/&y#aPK[{Ie1]{Nl}[0HA8{K?l}]bbYza@Zfd41rwNnXFXp!(JeCORxL*Q>9(D4%j*r7*lVN4d0.NuF(J>7DMNdn5!dWqm05[td9>GBhw&gv*njB>Sk?gccXKZ>8bL22}}d4Xl/iXxqGvv&-)SncyUew9kF%l9SIWuTPK{0>LST1]Lo@7rCj5IJ*wY36^E<Rijq0oSs:yAxc+C/ImrcABEJ<<4>IH<wJqkaKpNmPT!@y/7jdtb}AaEQ&zeW3sFz0O4#TtnZBgr^f+orAeT5K%v2Onn?<UqO6ef[yX3kEek.U40Cr^^Vj2JkIDO+}=Sb7lV6W:kW?<l9Ar>G.MGv]jm6CreclbtArZngPM{.^ALm6>GBylD{0fsPB3E1)^(^q60Su3j[3{Lj(g!6E($fV@zUD&kngPE(O)5@=6jwpgnT4Td-h.?B8x:jASWcoNVkK>hWH}JUVkJ!tcsEQt5atKo}:^#K-7hEHLhXU$y[&W7J:UMnm#IjvHw-/1I#b]fFa7@AI*sBgCHYPD7DT4pTD*JfN3fiuEL4XJM!<4ZYPFBxaS.?a43wH>W3qaeK}hRZmXooq(OVu>UVhf+cU<D^n/Hax.Ldm@*23aL+KK[rc<EPm3A}FVlOHjz18{49p6[Lupe%+2Dl:Fw{^@s=TTU}Xt:oo8HhdB/ubgz1<a3^ZF05Woq>$(}]*TSBaYtL/yjKlzQ@2$^Q>EpIC&1hFC>mXUiSCwoLr+0s.>t[sG=FK5Ff:=x0NIw18Lj}tZY([irn@ghbm*S{pm?pxQ#4Lox1GqfSW9wpL3<?Dx1GqeS.=*8EwO(.THA)-V>X>Sr%rO%?wey?YjNcm%eIXJPM*h3bf<KO<@tf!)7?>5&In<140hRl@tY<Qxo%0A>8XTL2/^d{kZW3>4>g<F:k3iICK}AvZYDZpVPxXz3s!-#/L=cR)u^E@jw)1l]!@LSi/^*m=E{oVsI#=^J04Rp:z8.#jZlLD+oJN-FPA}OuZ10=-suI}:]br$GjF6w...ApS%$O$!YYf%VsV2prYK?SGW&fZOd-FjHcdwzhMtO)50uMrVW)c4.b5+IT!RHk/JVb7+DK$%SAVHoPq(i(s-C>b2mI]6F7Lp%B&R=/nD8FUKq0TZxet(9{%962QF#v+-ztb<vj!f/n]O=jx+t$AT>+^u*HmHsuBb!AT?#x:T={!?qIyef>gD@F?+D&0S#3-2muRj>Xwx1E.Ey*FQNp3.v[7%[Js<XsU].K*j(j[0Hps7>!s51M!Z[4K/>04%/Ks!byP.7l@xO}sctN]#(PFR8tQ8ti{K01dCKg{ye%>9>IZ&E<bcsG*yoA.KEtW>@j(ts[C$KB}RjNf30o>)469CI%x1=J!:SsywGwC=[uy:P4h#G?Lx):aDaO=dEIi2u:}?(@Y:=}o{TaGkvO?wEQ>D<O7Uc>c+W9CsWe%s!k*eDQOIGlkbOvEY1:?:BrndFY}[2IKKA24:CSs]2=[r>zKDGHPkwn)h#I$-ZVYRzfVdVn{f8Cl}-1Uw/i0W24GJdAHjoT+8av2ISmsD7D2D=<UH:{Um^4J2Xj4j->{9T#[{AZMQmtr}8Iu*KPB?.i0]HJ!D)if.ZgjM}IY.Mdcd122npCgEL[8iT#<9W2C9j1o17Bh2G=O]rlk:]XeD@HF&IFNb7D!K.&2}ckEa.X3ju(jH1br!6p><nwxEOWU)bGoxgdt5KDajfdz5}*q=lEC9%DfkNXIi}1>}B%}Sd:dh(bGlOvMvM23ph*z7jx54Dt)KY]h2h)y*em96%p4nM@>Y$h=?P@^4^GRVjOkd>a]}2k)dxtaiemgXaS$$?yVo@4(-k:>$=<ZM*?ayqKviB7:F<g5rt)ViL?m%tS&vz9QOrN{es9?6-jF^z<YJ7sLbK&ls/LLDzc-l7%dusf3*HFWNEV}5S3qhp3)zgbrD15A&:Fo#<K$P6=K$Ff-08Bra9Sx69Y:3X}n&MFwFn3E}]%FlAilx=}y%{{!OD)9y^BHqVOOGi]=IFRqxnHc9]fb}L?IYqKG(6*5HR+/F7UlYC+xA0hUT<PGR{0?LS(B0T&LLprG+]OuSV54f^-DyEVJhShTm$L7NDrt+zIU+nS}e^qj^Mw#xfOMFf@f.H?IhRPVeUgqIK$K@CvOP$1bX=9eaarLD}Wv:[Y}[[4jA&MqAxl7^7qZ6Ds!1<UFThFPL]F[<}I&EL?hk3nl%O3/P[qTh)]laFVVf.y[rH[su=$&7BV()UD.7NLTws{A0(4S[M67XXYd/tB&$f#-muYzoM1IPBeiCmu+ISJ(W(&<+Ypom}oFq^0+WOOsK<./O8{To)QJGx5g$[mh(+(iDrUN4Ba+:eIth*rGR6NG4^]((mTG+Z=20srQ)X21Zgr./Eiq.GnJoeT*Jxcr@Buk@qeWqfl+KUj6E)GclVOusqW?XT.-gM.nAhct}&eTOlEe-%Zu=Lu4c}:}@3rJqV&iY^)*xM6pd/Zjsj!zTKxf+?PSjYSK/Mo7B:63HgkAR#^MNL*)+={OX>d@#}V!c+zFsKH.[{@pC?Sm4SaiPEugXQ$+m5%=t[RWdP3R?Yu%*q94[0*#G%vKvJvb&]:mV@XYFmJ1(5@*K4h)>G5K%f(^Imjz=8g!cnA1^fd53fYPA/R3.TD$9ZoCp2r?IBH]d)wbUd88<uBPpQlewybjkCTfH0-oZCvyP$eDliDO6o7edHk71A*iFw]P1=QK#n>Pg*wb7gIxp7M8E]!yY6HOJ:1xkZo{]3^rXrf!W2.<)NuI)!R<0i9fTBYPru#6I]:VBQl$zvOi.I]&A!u[->qVfE@E6-QKx*7/c$ZniJr0}GRK^#trMiKp/HpR91WFFO.W?w-nLR-!v>TF=]2!a[H=@q9yy8%XmtCBnY]%q>%:2lGM+XGB=>w!BYK5}s4d9*8T8%{D^uG)z6aii%h<Y*>w&z2&AbfjVM5#/F}i.gUhGxo0v}L7]t%Nwa(7x04yZtP4s6^27?RdIjvqrT70$.YlMTw9wTC+)9eOVC/dK+i*.bbF/prRJi&:iFFNdq$rb7as@4J+n/eSF85=9OYKx{R])t+=^P%1{!FuQ#n>5khA):eqL9g-yG)c:B@0<9.PQacLM]k74y)C-TtKaYOqFdDT?&c5.mueJ5(yA6[gqc(Xj09ntU<=5L<z#}oz5zTbJ*qN14V8vn(DL$Io.ey:UlP<=?&AZ0-TbbRKrNOpk4}r3g6l4.c]l}G6He&Ly7CCgf-CNR5IlR{0CTh+s]J/6EQq.I0}$t:)Aw#BRY?liPHg)<a3Nr/)W^A<i8ZxrE@6KczaZz+D7U?lVx-6H4!9E<0nC=YVu8-KVZTI7d98p[*&n7nq]Z7c&(S<GzHWLq4aKgG#)AN7kdM78(+{:&sE}Lc)UD2Gdsx1-yjCwzA@IDZv}^1IyIJ94rEmr{13)AZIn3S6s5ed3[}Jsfw-r90+FS1=V+zO9a.+v/=9{e#V7-$Me8%7HuE9q{t]jN%Nu3)<5LI:0WMooLYLDpQ7gz+IVz3Uv34x#w#<M79(i}:=M=me-*v{YrPmrHkew[Dm0FmSvblB6eay!dlQCXYStsJD}pJf1Rx6JAOdPjCi)Pi2layC&^:Cw1c@1VdH$?5#k9s+0>(^p/FZM8FF:]1iFotYlW#Dl>7z@SB#1kQH1%>KLgi+[4IPDNEHpiLUfR)%LdRhws)9CrbWF*YUB@k*L+>q&hrk7bj?$B/>%lbLS(!o?&s<!-B0KSmP!]ip?{.UU5S&z=?/9D):IH=^P0j48q?k:c(cApYkk}!0QWDFTfk0t*6HCQ9yuP24>rnR2qq>MCkk*-SB5As&Mg$tcn/twCPo+9vYDyT/6eGsnC1c+$^fvd:B7g5gmxlDT]83yct1S+RliC{wq%7i]jE}}n=JlPOn>Yd<DO+hBirg>.TrULtg0T1VDB5HmX<Zm5X9*y<sbBi[O4W1uk:Sbued?8@yBDCz}zi!>VT}L<?-p54*GLrZk&JoBkSS@+@w!bSG]UOw]#FhO@A]NS8Q4Og%jy.w?H(B#&ApfN&@U4rk5jL.f{lPyAu%QH^yoG<fePFS#l5h]rdTB/>%l]trUO7=WG2sp&FMio:k0cdgQ7>NnCC{Y*./a:HO%{X{vJz!%$ra0h}${#bM5J}Jbt>q#!KZ(w]#4?09*s9@NfK=rqZ46[luCI2c&JFo7p%jqGH}z{W)g#GP0U*IWip4SxKAYK#:Fe]XI!3$Ikm@ydU=UO2lwmFPxwQN3!yJtMwgza0O*BR2x4f7ZeD}KGq&ILG2O[{f}LmVD$[#H{/i&1@n^{Y4.HO6FXIy0fcWrxj2{hQ-{/IY6reu}#Dm?Q!r9Pm}HOmk{<mHHlcEBZb0vM0x]{)*lOw-A<61js!OXj5Y^=KUZX->#{WGF<YNR)Z*p*sQN4?sYt*q0e*lmof!G7[9=9=+T%tKD[]s:5v!*83Gc?Qw99LrNHZcu#o#?9vaHF&a-H7ZYW.eApyc@@wpE{!:lS:O}Sxtyh=)Qt67S4kw:Q]n2$[ESi8I>[QaK-1>MeUzz{?bkZ?ma>:@.&G6QoAU%!NEXgQ@R--yH)!?}8dxG)wonYB=U[YT:8qytMs^Ke&6dMWGf&F-y%F)pnOuE:iL9J<m>Kb+tEDcuGdG7g%.sHOayBew!iv.]mde#dD-=w8{Dx)}hoOl1oL+JUF/A$I^lAYN%PpdOviza2a%@:]cmL0e$6bF5&L6SZFeoWK}/mJZphtR*vTw3gJnyP=lb(df{9D=uuZE%HFmXL89zuqp{yBn?9?tp%:8YRH3Y%403*LT+]<Grk@1GnEBwob/KZtUb(rip[9@ZWMWG{Kr%a&P7vT>/F?v11R6uT#QIPt1]!!zpJ+2F6^N*kr6D})rXWIiN%Yf2jlTkwYOk1<xJJJeicxU1VC/T!WyzBZz&hHV/=$yuef.=h2Ngm]g#1oDJ6=j}3OU]@n7jQEdL41%9=f(.s{YTuNMGtYbZ1m3y4$>Dr(9GC0v2767ta)U3Uws{<rjNT!+T4:/GB^DiexgSOT5<w+o4O(cwJ9X[}P>&AZw]h9ev-jNnx%:#ygH:hPi9n+.=/RFTrEE9NjA0tyS7.+@nROO[$}{w%^X4DbBky}f5}Mg}FfE=T!}B0Vm)Besh#>YE8QOI+-HgbJ$HI3}&o0oSH5Ie-ezh7F{aM2}M)tO(m2PDdd^}^vv)WVRcpB#[&GZqx@[M2OBpDDNHq(M[OoWl/blB<Nk6dt1k^:cgoxQJSZ(eoqYMn(!$:.<RCRbGV^}AV%8?WETC2}T1V6fiF7S}Rz9>j<fhTCHEdV(*q1YNC!}?Nd*2IHA/c{?a{M4&R0T@M2]:TG:pt]kqQCL=qx@{r)jXD</eajBO73[Z3CB%>MH=>zPpNLa?5FghE1hf-q]?L@:oJ[l&veSF9ZK>a3<y-yLBca4uI($Q:5HSjgzt/D=EGn+V1QP&&.B[C+SUdP<U1Hkt?42}dHIR3}5mMy7!X*4ETdZAPX2lf2:(o/0Z3X5w]Zg8joZ=0Z-Q[4I?MF^fqbjMV/Knx$GZ(?uPkij{7)]{cQjczh.pEbb?RUvW?iU9y)eACQtX@w1wpmS{3%@Nw<6X-$hgE1y5HfpZzrK]1KX9ges+WRTn*[6BO&4A0iXjzWj5:y.kD3njR-LXvPm$)0^5l8dp?@t[Ulnrra^^Ebw4oGKP{WziC>fJpT&J=robdz7B>O04jr]FR1p*Dgchy=H:d-A?v{s{?za1eUlNK>e+94J$*lz]>5R+E%+R^W?CXdYPaQ53<o!D(itu2%9rLEF:wp/ffTt{+F?L{aXqL#.9d9&5u7uLE/Pw+ofqxey5AV%i}yd$Ah/T&YSD]6Uk[814{S!2NfV1V@@Le.k=#US3gE#G&Jd>$YQXy:Ib@5O/=1G:D5$o<*J2udQlP&#/pzo!{ZrUx&t(+)m:eKc:t[&.Z]8l&vXwE:<PWDIgr#p#p^@Ayyg+E@/97>xw@(#5D1hH^Mnz5/2%{FC{!@yylIeE=NR-dp-qO02u#axa7yx}4X{i&>8GVxKgt1.:^!KB/?DAE9Xe?/0]/$CcmcO#/N2s[RF]KpAlqn9hjGM+qo>iv0JQqance4NGk?aEAo9-ICEQSyzl5+<i]YB:B{(oH{OmSgBNG]2UivwxeOA(.v)NA0xfW8>m8<-6@:VudDx)?q-?Nc/DJ^BGfT$<XGETkpJxI=o>QT6c%TZg@<i3{A?H$0#=&o?WO<7mB{-PP6t{#[N3ft?0mBM+8lL6xSmR&SdmLX$?#HqMZ$!v73<QYC<V*NUX{yf!5fn6WWZ]U$tg*1:sw8@(O5s-QN:HO5}Rw5X+>IF=3sx3)Cmcus7&?=[ybMX8tBUu-uR).i/nqSl:auh19Q5pzu0:!nvg:r+k^eRP<NkE?G)0W67AFb+0rt$f)TQ=R1D-<}fSt1G***dv5hP=Uy(l*PqCdp!qji{!7q)=@>2BLLnnHByJ2>kIfr@FSw7:2mkdo!lq}@6N/Qv0e+02u&iP3bUH<u(-Fw%gPE?)FtCTRzeb<Z2w[u]wN(1u&GSsSvLh6Du!+4m$GK9K%X#sNhOrwNhR*qtHad]hgJsWpWsITDk}*DS&v!Mm[{!pXq&2+ZGKk6F/aRDn%{5X5>}eEu#5<yMfRb5q==85j<f@:Gd94(J4ntZp@q?cFyn(jIxL*TPonZA7Ha)u}g@O{trmQCfthyyRue9&5jq1<nVFP#osN#}lP0Gk:?$2I*le-r8Cj-<)h/L5:j3E$rB^]q-s5)bLdR@u%bZ}S1=99CKIJn)k>ZyemYi>>q&Ph?YqexQl*K1@h[el0{(aMOts&-+A45fU0[$iw1&#*X.y(Qx)oIk%*a9aHrZpYHJqa.svo4*2^J4dx@vV0+ggUd0tb]-.=Ky&tZ/3@<0PZA:<ypK<($9Z^&JDd]p.zAqhyvtpDHk+kmVcwNJ<Ve[3U9QUIBF1!P>J0}Y-o>UyoU9YIB}GjUpu=)rMa6Lf-OdF@]vOFrs[S14Z7UKXpiR<LAhnZ431tTQn@]Z?/{Y+>d]Y@dp8L}WO7.!R!T?c?#UxPT!Bmk57EmpYW/6B>EJT=Bxd[{<sku68(>qHEBG{%htQc]zo%wh6rFrYu5Yuvl4wIJidDN/DaUYgkNKVnHGBB=9H$hhGmZG*c!mdI^m:ah>L36n[5!K(f5RYL8reVbP{]%y?$sb0HLNs4HiN-KFqyH^4FOfXjW]jsQt[<!mOSOg(3e8cjvNqo^:-sjH{8224x<JU2!]droK4ax*bo]*?AP^Oy-@Al.[<{bo#vak^kb[0wPI<g)>Y7S.Nqmx]FeNQ280mrP]0He8Gkgvyj-vN-3==pIj&!4aXgy?YXp1*.&C(dh^upv4)yuZ=aSrsMD-E4B-C7!8eG$-bFcXdV5Llk)7ybzooY3]WVGJ^E6NjRM1O[)K8lI$/m*Xm)wP)iZExkB<g9ZLU6]aUFbwGe<lC(f<G0N:dNJQfCE9TqUupn4qQ#vfpGZpw.+u3x+dG7p7Qesb*i^@^[<LC}t6{]?bKV(u!bpV6{TgA@]J8+kq}][s!ra!$TgA+4hr:I.A5Cf4&3%B+X{xvJ>hs+}?:WBU@X&EDuoK0Xv%/DX4@Qo472BylpU@bQW%cVa1Z.Xi>xBhyW(q4zY577rP=doF8^^l}*z/3T..i{5/(=YY[qC0A&B3N@2/he35cY[-2&knp(*G7Trv*TDwbNBKVw(5)m{Z#lp#Q/3)jZDnHs2wQJC(64v=M=dEAbMd0I#QX?D]q&6hA$<B9j4a?[uZ=[%LHfsFGDe^va)Uc@UtdHC[2Z4YK$ijcgw9@mHJz8@foZw}I:yHC<Uq*bQW[S:=>1N?x5TXqP-/xb=utC0$05h^7Tl<h-&NNCdfY82U^2E9<3GDU>xTQ*>h(RLXX=P4#AKEi@JbV%4lkk7yiJIRj!s[XJ[>y3)=CYp%H+AixJOZuy5U!8?#UP?^eOK7?yIZbHv!V%EW#fy6{KX:+(A?lX$1Td<cpyis#1wPs>mRp4vKE#g6GUCa1&Y2np$kMf#zmymbhuIg5<(t1TtM7E[1IX+FQf3ZJ0:GiEatc*tei<*fbY0xmmc&Z{C&-{X5B.bCZw]WK6(i.3U(GQ*BgDP!TY2Q1rK)yb/U2}j9d0GVGms4yR^<<iQ)iT=h>IGGDL2>!HuTlK0s6.t6u2-I-]^}(O<eewc099]RER1i{T&cS#V81V+Wk#{gqcr}e{#C/$Nwwo4F9t*NLdVWn}#Wg<6Z5EgIXR*/w&NaM[!S35TY-Qy:-?S9fF&gWLblcQ[[}P(B-Qc.B7Un23.jrqNDz.}@gF5S+$ylltsp8ok4[fYexUe{Ck]n4*9FSbpe3y7I.WFjjj)O#qmr?>W?KoZXPyr]qLPR]vRGK]ASgw^mqnQz&<xq#d0o1x*[IC3{JHVky1YWE>h<92@]OYPb!C(^}i#(r^FPh{u3+?Mv0lm:iqkr&j:VQlW(FJ1gCPC0Mq(9ZnItkjdnuk1uq^5L2K0QSfhlJkY>7[P@}}EyBc(29fm{%FL}tZm(yoI[C:uM)w(>pyMn*PJE:wbIh9VpZ)Xh.(ore(8s1V00q!bJ[8LbH/e6N*^<>D8>UuK=h<q-4jRx$z^eNL%E@9dv(MyL&AE@9lW?$3VgOp8%]txoCC9b-)]PYFBi=tM[WW=D^)*0=a<Tk#n(iPlpWeJH2yW6{::!dMUs=t.{&{}2HcHz9(FonXl@x724mnJ>B.AIfInb^/bZAnMKwSy#^$fpIZU7Bu4X}74+}w(HA^KH=ZjykHYkLcIJi[.g@ZI^Z#J)jsYirYXc^gQBelReeR7AAVH>s>R2RVH?QIn)bFmx(m{ZYl3!/zFr&.t4}g8+.<<DVF%)oVz9OvJiZ(Spv22[mF2-QVEmJNDbVQsMcL1p]kWH}ouV[%?hvhi]yrX$6HsgSd7{/TWjD-6K<+^jBR&BYTbnWj7q0IBx2kT{Qm%4ZR7eQ*NvR74g&Ex#**1F}DFb%0CG[qXeUes2}]mBtYO.0B]d>FF)RakL*%-^xVb>5DR>M$n]WDwu:00sk03ia19k)z.oP&i{Kvr6+hHy7?o?bltbK4udh/b*E)aXg.KjScdT]DM$ZPo!L@N-&-V:aWQVQl*]iU[xpO2*D.}S>S@2Lq)b+UkF+vCA8tM3UR5:b-fD{S1csFbBLwhP%IP7@5/5WRV$x:ge4Bm(#etEVXKu/bIenLG&]IDu%J}*xE#rnM<TU3hu}aulk[Iy)kPBsY5P8:l4S9AP3SZ<nera-$oA@p#ThxdMt?a}/.N0.PiDXnSY:=Rj]vPh#F%!6FNM+5CSY4[B(GVKagmKZZ6hO6?9W/J#)A8]QqVgP-9@[LG9DOHk3RbcMm%x7$txe9miH!a=D(CKdk.K4Js}a(eZ(xqxAWQpS1$gY.oe$4n3t/9y8Ej?{Z4wm.sVVin<si%2cG-X85P(h@k@RYlgo]O%&mTQf2k5+o4aauz0eYZFlg(.S+8mUh#wl^$^Vyg!sUq=82GHKGi@WKRq7=AZs7g+/!YVKm4F8YU7)[.p6)V=D=f](!*JfZeW:kOB290HL0WPzy^rs:2FAnY5%&y/rh3b}UN&ITC*%<=?taDp1Qd&<GXdv1yPTstyLze>Tt!/nI)O:]6=pq9uPFo:bWg1S(xd9<Rt!%Ze4{ot4wHR):=KVTzAnSMspZaA2=Kp2o/zbw*q%iN^]>GreJS(ehdH(KOIv&rt^HUQUdx*8PAWp!<T$Q!iHQ6un3WK3f8(TEA@%/v!E3gUoClFuj6KhCwP+YMis2HNYmSx37wm+!r#bbNY:K/itI@Nu!9)[Kqlb1o&XWMeF0LAV5&l97%mBwh/ie)Z&t>:odlt-GDNE1L)1U3U4=h9^WX<UhGV68!+1wdPXTZmXR[2O!6K+/IF8]dZB{}Sn@Y:YtOI(/(WgsK.[!N]p+GSVC@8>OF3qhBbLroY[DnGm5yxiPEXZ.E0Ip{^6+qRK&Ja)pP7io?lOUKK^jkFxHTp$--II3^J?WCxGuV7Q>]cho2$j)*Le(LO1#KP?d0f4LjUGh5*=E4)/=oBfJe?paRylHa2*2X!.<bXf5UyIf0!R=4fN-!t3sSMOJbXX/1KDHjx!Ezik}GinpZ/<mHR@7:A2qe<i2&#naw:cGCQ%S0@Xnn{CMF-R10Xwi33V.saz8K$=ZpaM@!Ok=p!4Y@rcL<2OM.Fw3sdi9c?YFHJba>be2s9lO(D&UdzZwhuh$[sOlN6Iy1syrILjh7zQm(C^H-=#fiMH-tzCVdIZnu<A)h-vt7mrI8PX5Bw7touGV[/Mg{65VtgT[SK25-DI6dfu&AN:[b+ro)-ZU#IGdIL5/N<o$HAcTXj+na*mMpX1S2?VX3y%8v@L=Qp2YXj-mAw+)Ve&RC9SsC)N*An./F@QW95AA<6(i(-QRlS}vzBr^tl[g7t}Php}8k/o+%FB986.(]7MH*WIx@*3x7T4N-Gi/#/:TvGy4VQ3?F[Khwi09]Q%Aou:H<Y&c[AhCCQpjIz[Pd3i>nEG2K:4{nIPX4u#.BO@bfcl52*LB7qt$2u2R>(7r294gy:vSE>{h^{I%[VAmsg5)BcmSW14$QYhF5-2^ac>c5?IT1kOoCXq4Vk4OE)8xBw@I26WylkLt3{E%8(]}es4D(5Cfx-MVMJgibx>C8E*k:DvN+lFG-t4Jl-1D$}!IgFMk2dn{^#qA*ojaD(rY0v1fdGRrr^r<qAk2$rD2>bbzb!]4:3dg==HDPTiT>rQ5jFs4q^:dn&MQW#:.khF(/iD<O}LTM1ihh+$:GFOk-gQ&>KCS[)$qgvGksx9j(7.ZzT2z{Ifwp6/<<6EuH)>g$T![kd8pkA1l&IT2?1s4UPn%{GaQS1<UDu1L{hXNGFA1Sv{hL(u[&ygl}-ek/-b(mvDuw63Wtv2=lS)-vp(7(2)!p[{?puO+F)#.I6sBiXxlM}9{]#z?OP*U5#:7XXtb/pX)X}[#w0zS6Za+MVZVRse&bpud!prKi/ev6-v=(YJCt5SKg^jRq5P&[#FiVk1OOU6xKd2Xz?ZQ291^Ed/WEhC33fH4*woiFi):MG:NS3SSOE!mSdiR6gL0<EvCRQi/Gb?]4B0BT@yh<P!S7Ii{UXM<BwpqVj(YJ^cnhi!xWTjG4yF(*9/DC2lrq-eA&Z%JCrSv[SgGaM1v^}r@2j=k5c(d?%I}b4P{ek:Rn(=y^9Qa0R@A9/:1GtYhM<c8OhhaQQE8t[Nhu[})o81QQ$]wz=06Q2S#m@z:$f6To?NKj/PxaT6+Q:0@<ZO!mCq-3CTA^b=e*/EbWCj}aY:pbr8^GQGCT52[&UFzBlBrdO<cThVuvhmc<9(60=lDBuEZGtruwS<i}Kt^-4-rY!KT0DpZ5PJyJIA>)Czq8vhbgjT7G(nil>W$B^1EoTN4KH%Z(bqCrPX!4LY=lu?GHm#Ynq@vnpr&GS+F00O[Nyj@W3tvZ*I-.6=<m(&+J7b6F$th)Rl-k1O9&GqpGL.Z[3b@=c/WzzW-GxjsCmETvOxScb#v[P{%J+udaurf7p5A7CHaMo&qX29MDUN2vO?r.uwdV7esGHjC($R?:NS(0RrcM-+cCN.3Iz@A-zS2VMt!f!B&:CpO?/u6YpGOEuo#lq@T2rjww^o%}+SlB7$ZgNar%WPGSD-A<TqFM<?.>]GD07-D+ySe/U%{h>vGf(P>:E=l5(rr@H$XQ7P%]GC&S*P}!ff+]*9iEP[r&MG*5nrZC{Mid3!F>B#AY2PP-}=^iS>d!AVvZ<h&/slQPf7v1h=weB%HpazfC=KA0^yVEzW-Qqg=$877vaK+GZ$bGCrQ@e50CHR@lA:T?kliH$>T77nCQo<}DNvasruySBo.24]fBUWWZ+DRJ?hJ36n1Vr#5.4LRGiISkMg0^6xmudVlH*{X}q>-W@h*yFODDGmtadLP)d}+E+^]]H3o>5![qo^yS8DzLcZhJYn9H#-?h&GF}{(b.^BUV[xncxMVB>>e7DeXtXZXd.IkCg0zAz8!:=?T[EXJ::2iz1TGMEsGo0E0{lI>TMXV>M@8#i9^]P7eWC-bRYwE+F)zp5KYtL][XuHY1oXebU.$:8h5dsA(X$0f}ty9ao+S3E!tA+[ye)Vt{:2%G[TU(Nm+39*he@I:{1lw[YnIO?>d&@uS3-IE{]4KU8.NrR{iIb97a+3P-?Sl{1)xe{U8}X@D[qbi%sfoI:VKJj%IBM!Eg@n5+(IooDk+@LIzo=NO-z!ccmUYS^CN-D8)(SNHfb[NK[>:0fq@?dkBDr:z=%1L]dUoy!SK</htL[[4Vm%tc.YaO9$N0Ga8Yl7seNra+<*WGHCEG1BA:r5%I3fzT[fuZ25s2Kh{SeX4*onEqROAb5WD4A7@B{6+1}1w3Z6O9vIq#k[p=t^qMVZli=AYw.rzMh?jO/:fV&s&I@]C<}d9fFS[8@i}qFFf}1@p/y<T^Nqmc1Ee^{U<V/B1u-O9}5bSSM{2h%zv]ZAFm[kyU>Ts^MgN<^hJ0o8+uZxI2{v&/E?%U]h3>YwegCU+Oj9pg%?=+mKJH@jz/]L4&]h?+}@PGfV}!?&oPyZmpUQ]s}h$5LeqE68K-ZtxhM-(vTC&05s3MLFdP@f?%^jGp1h/EMTm&rfZ8hjpQ>Wts<?tUd5)^xHX74x@%I&wUtgbxwyxh0@^cFWhTza-/fvQGF92[l.!oT*B0w[5o<2l@!2ew?^rpQ^M#eve5l2w5#-pzQLt3d!Kf0-E&IikLGlk=Q7Xn$mIkeu%(5t}aye(oCprLtsw/tn<JbZwCn9e$sj&p{8t2<W95wMTj$4<SaY5xX8trn@bCTutg8wdd>L<BNY9)FN10Kn3&@G5.S&!4{/lJZ}8BOg0=St4Hj8l:+7iHhP-gm6G8pm0UE*#A:Jq-aRYvG/Ffs7k!-zJ>F5]BfVnKtaO%X.MmYfdf[OQwEWVkUkQTL=hs]o8ww3)xwTmV?2{r+Yld=g]2Xd}=D{(wtuwV9d0*TCr<194t@Qr5dif2/RGWopWceciHXLor!M9wk3Osc4Z+Ji+gCHgXCC%eBu9nesIiyeg<OdH-9-9zHak%(/Fz7aE=}5)=ZduYt/GCDkPcqJ?KSK%iQnw!<ui9?MA*/h^h@nsg^kAY9PVLA@5YGXb8jtIH#IIw!CGm1/a+>joTC<WfsU+qPI0<FHLw7d8tx3r?7c9T6$4aXb6vkvNBbBA8voWut4lS3?V@mf%L:)}qp3AFjgi6@8SR[-i3kmY15v6-@-e5*kU6joP&L!d}aj3.{BVKymZ(veiL:A[J2lPRa8dz@n^3r^/*Ozzity=mgPb&YO&ngrM*}#5$!oN[J#Y}U1RL<B]jjvR?}V{j]N1dU=uHNGBh[!g.Bj%dOrd5)HvvoID](1a0!FJB{4{(kuw&F8bs@{]#fk]>[]Ff(n1Y^s76b7.Rkm/tn%ja%?N13RU8yXCyM*LH64n(cv6g@X/RU$/6fGXRpH0psW^1@*f<vqMIaQJE[D>T>!t]41dm^(^m!t}pg0}mjB7Xthmf}W)<K=(Ckn79Q1D5ca.XK?HO$GJ%zD0M)2@a@l7uYDOER@$gO1bWb6=Oc}^Y-*CQ}a[!o%ZyA{HHGyG4f1D@/%6<lDyn@eG5[cl4vo(j[}3V2DsPQt/c{*tk67.Q/UTt7oQ9#b@tei]07*^tbUN46>}Zy2se@3G:EH47$)zJ6$4&KhN^31-T<2nXf5G}&zj.M1BtXZic9g}j^zey>56YbN<g/xBfS&xa]-1L{eK=>rha=dzqrq2+W@RMuP9jK>z5c6%/ud{.&YkNT}9B&x^9xU67bAI2D+)^Bo+M[=IYP6y6sCAKMKS<Tc)<VPzK*!Kn1/Re}>:F/bm<l>D-V}yc[q@:7X7BjG1u-zdIm}Rk<YL-!VucU7skRyiuXI:/k9IKxd52[TD*x#C^v:b[4JJ6PVA<5q3A}$DC6&y$cfl3.:>7SELCCm:Y[Z{9T/OFh&@L=x(H]K$Y=JLQ[1Dsup1%0@tSq(a7F#FI@HeJW1EdAtbo[B2l&v<K]uxj(pB?ry&):V2HyLtt5>aE{gyjN3JsoP>4R2K(RK<xJZs}pA34#PdCq)AlYiL@%CMa9CH&5Gz!Zf%s30C>AiTo}[50CI=CU3O[hN2T0?t%=<SoVB-H>7JumDr@LQwSAC]fWmp78]ya*2kpWYsS5<(zC)>H!0wEG1Idpn(nM[F1>LJPZNnL>GZ/QZp)gFLOkKB0t)MxacHUs{4ObNu#Hhy%0E)Kx&r-nVvaTg&YuM-Dj3{Q7-/c[U3AIt3#)>9q-1@iIO#^B}:+zBO/0*l4eI2OI#F1CSptJR//lj.yom)F?wJ??ZE0#azFQ7W]R6P[92*l3K+3}LUvx1N*ta0G.>U9K.?jKCFcoyL1{Y]aC}}gjd)%.iGcLv5Ck(Y$Zm]8]Zj0=J%3%o4}@r:iahj1@G>yWysL?Wd=LQ)nXKY6ZooI10I*:R&&0(Q(H@{s=:u=$lq@ot%7mS=UR{@k=WL*6O@K[]5/kxk>U$7]$6OQ26}QsIJH?TrQR2rSZY>jAuQ[elIP0qwbHX&cDY#la3n=hwSea3*9!0K&4nj/wst&iM8Vc}IuV>hLqzGWhvTmk{U})!^>hVy>PNqRYmZl/(+-/L<d.}FYqUKfdMM(6[QhAVk0Of3gh6rGDnZ/b)R4Q%<C^#dS!vwCgoyyFIdBHe>N80m9/Ub-?cJ:=DXFmPkjQ^7uP?MT2]?Iw@&n1F/qD*<D5lwwvlS^^E-mMXJG>vkU=+I$r[9]L-wO+h.8]yFg}^eMevr(+dGH}L??LGh5xireE5iG:u3]Z(G@8%-xj{9s:Rc4<897#hZ9t#/pp3D{@08%g)(^[he6LrDT<G%A]&d{2gDc-?^ir^FLH-Fa9gCo$>$^*r<)&]D<)?1v4dQ11jQVeep=u.ZXfz!NN/a*J]]}z#xd65sHCc/?7[8<++uD(q+M}[J^wd%^yt-q!SjD{:/5kwfy74>iM#O?OjbV4LkSr$WG=9E10kKV6@n:]99(UC6Qj<!J$T?KZ0rqcsz1sj+%nv@J^dnKBy{v*0*gK&Gp*wR/{WtAi#UYV&5mCh7WE0l>VBa]tH&O[FlIc=]y!&1n><nFnm=-{:c.LjQahVg2bhAmnjAdeI+E8::gtC:o2yRFg{tn]@@b[q8>L+^4L@7^npP-mq[R?qDpYDfrFzj7RMXJ6}<4t!Z+tlQd4ocpB1B5@SPL<47DhS&xb(o3f20tJGWqggfD8O&PPygSb!U)KKz}D8wknb6Lo(AGc8kaE)l}]6pgbRZMeV:/<)E6RBgl@Hob(PoP>budWG9&QuhvY{Ds!@6*R?";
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
tinf_uncompress(src.subarray(0, 26708), out);
src = null;

window.ROM_BUFFER = out.buffer;
window.ROM_DATA = out.buffer;
window.ROM_READY = Promise.resolve(out.buffer);
console.log('组合金刚 ROM 载入完毕，字节大小: ' + out.byteLength);
})();
