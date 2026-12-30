// assets/rom.js - 筋肉人摔跤 离线自包含 ROM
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

var Z = "!X3q}r8}^mE^T]v-!.>2!D6ava$b=@QF}Z:i?{nXpgt(+zm-P*MBrC!V#9^<1FZj6!KA5ur4J91XH:8yHhyNYu5SF(v:azGzQ}&:lw!8.DHRed9oR=l>IukYCC16]@RnKc{JaTQOvu&cEbreVX0wQ[aDmGH4uIi1rXFu0S6aHbZY*a]t1ByZgcPF{o%O=OmCD-am2kK>6KrT{Ua8A!tLnb#Pc4!bF@]cKGyG}i37I5zW:EF-OSWjg*)Pv:uh4en/P%q)*KCOPc=yfQ2*c#<U6ROV/NvDfE/68?Mu$2C:jT.Ddq>>gM/oz{9-T>h:![{n]qX.Yz<:i$>K.<kr6v}fi*SG[W)pY0AwE<T0l*f@NEx3zzHm<m2wJPD7%=+H(?rhtTc/4x904p!dhjOCX*rKMU9-KYiZ{MnKMFEqCT*GCL1>EYJ=:8D[K!*-=7WhmBT$AJ{-g-x(!dB}331:Dnh]tvOulkB![?&1rO-nb?Km4S7p5lmW#Qo&2l1j&kL@PCqGn=y2v7gQi0t1B2WTWa&q@)u0RZf/<7r37]$WRCYoJ-a<eH:D@wBiJSKLb}<EQ(<A5?elTgiJn)A<6.G-SmPeyrFZeMnSRRAlj^?<>FVG<bi}-$v-wuO1.r8JJ!(9o*Fu)hJGNG(w%kFelAt>w/@R8-L:^os<%</8U7iK(N}xX1@sKLdO[WNSL8DNmWpz=O)NL74WRFNCNP(fsp7@k?U([)r+[^rS4[]5Ul@ysI$L#cDDNLPP^#D0m6+d.RqQb6XCYT.8ZD%n5d&Djf%Cntz]GW(xQZR*?/5kCWm=Z*!8nxb5&RUA5Ss)&u/Q3}}2)Y]n!!UXxm0LY>Xk0caPst9b)H6t.OzzVUR8-]B!fn5Op@Y3dW*enD35.A&SD0!rSLMT=6d%@U(ap2LYg*3JFiG/V<vjE:kvrUq=JyiK*to7rcjQ@!77)@drazPk<tnE@.:e<j(-=+wf=ivk[a@QS5hMLx0Ms)YU&V?>:{*3q+1^dMf=Z98-mF^bPpugSrv0cD:x6:dns=G0@ktP&%+9NoTHDRdPGeJR0#z!4Xt@&hS{W<]i#)hmx66Y:^<@]SWfGw<61dxF/Hxu&<2hyq4&q/Ld28hF$O1OnB7HSrl-Znd7Pf<*$DR*d?C@rny^^4mtDTd&7:yUDp*M+9{.}-oo9nlZ$PnlyJL4ya$[XJG#P.VqWpgBUy.0X%uh#O2.uOU5pY9ZO8Y+Nm?z4qVf?Zqh}#sH0I:cxJ2NV}wmVN&:#!x6&)gr@0g*XZU<0[}tTxrOnfe9evfjIc=hB#!m$oWIU{1P)CR^Z^K+Sr&450P!wIzrnB&^bN-<U8]!/$#oS=(4(MIP8x%5w]gInQ4&^LH}x69Ky0HGi{6&nLvqB&2Dk6t49S!xq}oRr&33q$=8bve+Dg<&=Qrlvr*<MW(jRjdo{x.1(lTuvL>o=YP}1XCuek64..qe$zy:kk($wj:rJE-zr#@/.Wo9{rIZmH@0%vZay!?%xBfw+8hf<IbTo}baZz4f^#M<Z%y+/gUURMyxr4zHF1ltbwBeqeL{7rJgcjSKq$f38?5[EuEahR%$7g]qLJadr^?Rx%QWeoScULz8PJ]9w@65Qq<t#+0v+2pU3Eio:<YAJ8b?b9&>[M7NSSsQ@(?Hn<sirq<?pML(Z35C1<920<bgNgNW)PXxa:}]xVRUbTV)d1fLtu-zDp4w@.3n28kd@a@CNP.i?l<h8N1vAXLfC8sK6s.E+d0K<hgV[}&#Jqg6v&RuNJ39!Ltk=Ym8mF$xVyoy&Df&MsM*D>MU*tc.0chwcYc-P+FdH#2I48qlu%X1!X6@=Y[TWr}h@GcC/55.vyr3o5Z/e]j@AFWc8f<u%!KOZcxt^]k!FtOL8rT%s@1EZrO)b}8HR/CvR}jb0$/IDJ&{C&b).hN.yc[Tf*4glTQJxbWi9z.=8^gp7.yd^0<)x.Hiq>0Ry}No5v[kQbZ[cG-%IoNwM2t^)L+7fIsK<xBw*9<IO@wse6?7Di6/7U=C=DgblOqnEREu%Ow}!5tnfGnq*UYOtmXd(@OHMOXwNvXfYgEPBuGr)P1D:irwSww2-v@rz>lbEuFxJg1g&xKYLj{b%xSaL.<xi#{4m+F6<d9M.(Ch1>xh.Zz<5q&s7ChR0%V1^Im$R/VGE4Mj%j/}0%mI*H15XOq{FA?U5$x#yZGYv>%QAB>mxph?}-GjFrOPI+)BpotW5zF1BuC1KKd-x/@[.3f%T+cJ%KYPT2#paB]$kfJq27b>i}aZuD4g*VQXfd?]05r{<e3n(Q!Hu]Ymv6=gJ[U[GNEgAEsA{v!IibjwiAV*NwTs6x-ht9S@p!^NV58r15?02{5BQJx)-AUuK4(r)5g0WvmSMpRA-}4/<W}]kwg!SJe{ba.K!zCns)PdGDD%4X)KrEBVB)WEOh)}El[K1<!q2VQjoHm^PN42M5^)60*3rc<sB4FM^}lD(fW5F0Mjle=ok?jjGxNdDe{dxiB7#S(}KZaxq-9QL=2S?VSU7Cm@>7MPOUVC<5.E-BsU7<Zrgl{pO5wEQsqZ{t%L+RNLo*rOEc8p-pCzm!2Xk2>t6I&:W?4V3%=zyt[Owrg9rVIEUuXZLwe%wAA])QfZsYnl$Bc]eH?#CPMhB})mJor/w0[NR&irkm51X!SwDt{WQ0Ag@<(jrmHu(<YH53VDqK$JcqcyaU0:r)g@GH{0234Qd@jSnKNGui%ojUw-Ehy31P&B/yHo$9WcQR&{q/ZgpGbrm[udSdR)Sv*6CY3U1r[}3cO&JvHh*d?kpqb(D/6Hws*iJ2y1Q$4wyPZD#1MK/E&4DC?97}3WqCecKe0Ty<V9JUgl^Z+5M>9f*T>t}B07x.c&Y6h2v61Qfl^i(BvXuf*l@DQLS)b(lnwhI?M^v]U=&=aN/(k/OBh+As:4lXqUY3o27WaU{WI0:j3MISb5AbX.!j}oJ6dx2#Fq^c4@KMDMnZ<8kyUJ3w<PXvo:M$Q9@T7%VibStU!q>4hJN@F5+=f^MUZ:u%zhvm*f6x#ZNl{Yk+&z[LL6uNbY!j+vwE]0viZ%X34=yIN:3V$luG3Bz}6J+V(769A0oFuRREr%7x6R[$3REj!{ljb4[xeSyQ6QS!%W[Gr4t.HotK6vS-hIvMXA0%XCD[DeKoXBkD{9JqEUNrcAScp8HQ5-4uutlG7YH*(AP9A^yiwu7UF^Az26wi!ak%pZ.eu1SLMk>WQgK<U6o[t[5bQuYQ25VB{&s]b6y02U<ccIB3ufTn[-#Pa%yz6rJDIqE/N98pxQGXy-Ql5Z5y#nQjJB]S/xvy(6n}Sw0GAldgZBz%y-.K%GxYbYirkan7W:w)#dYdsM9FEto?3$aBj$$(t/&m]GB{+aJnL!en.azQx=*-XPmL7rx0?n*Y5D@**yU+&PhUOOp=9!@TVU!$=!3^xM4CM/IBH}6G(05R?td5G$(=K5$z9bt@T8l@J>?r-i<q9*h&F#QR/QxuRW@{oMeItS8)yHMI!ywv0}>0mSt)m]@Zv6R+{)ytv}TOQf/yiuM)&#ik3DCwiC7TabuPj}+i/<=#Fb%hjerysDk]dJA29o4LFEXuFsfJUo3vQ.zDxS<xp5ZpzP3TJ5*P9MVCDlmIEO#5Vsh!H-M/4?j(H9q^iqhU}E2eVp(hfw)Hq-J9Tk-[Y{MlA:S@Ia^%f[Yo(GP$#Lk?La}iRcoCWn2iQJD1Y8u($hcqXW@o^JR)r1^--)iN*oz:GJ+f{+ASp=5[So}TtcF=VU^f9wh2(3)N2T)z(W]jLTm8Bu}t6krbJ:rX6Ey:bv&a#fDbKWZPfiZMgl&WTFnCp.PYf+1#roPQMjGkrmIwqQOMcme?=R#Yc(FZs0pYh!!*Q>6D$F2lCB0w@d9222mGu<nI=2:Q9#FDDQsqCWN/PA.{xzR$W)ZZ5Y#0NKL&QZhIBFdBEqfw3-?PAWww87kWcZYtFX+rWqQ0w=AX(3@!XkX3=XF^V)a{h#NDh$u]++i[{AG?}T+YAGj&(Th9)0&!J&CMx]oO=>aaHRLV:510Q&1H&$%ZYmm$98Ig(7Y{r=u?G.A)DGoGPl9()!+)9+*IuOhb9tdql(W}j=>3J=5mD+JE4GizyXT7Yck5PCPG%M+05M}w0qMocS{^J#uqj!o>8k*qlM+jmT)xQ][zg9]@]llvkkQ$4D#@%n8z@oX6JMOM5J3BARQ%h?9J>AZ&8YEQ9IBZ?:IZTz:68s(dNUzdGsY6S5ws?*C$d85m/jS@G&4Ke}O5k)Qc(QiED+j3/.$sGAKJwx(]}ZSed%3sYc/Y(@.ikyU@?UR[LGAN@*AKnSY%xbe>kjP+OB&:EZebYeH[Y2{{{y1jqE7/l)(8jHK6zTx=)/s1zdY>M<-5eYtlTr^kr7J1NVqmGzw[cfOt!KcxFzV01Cen1wTw.in42O?a^/>UI)W1Po:zBVI61tkD&)A/i2IV).w5zUn%Rv/Z)Yn}8:8uBn+!&jas^r?D^tn/3}Y^oRaO%Zti.Vk3mZA=EOMj!k>8!/Ff#<V{O6{v>D}V?#pT?Yll)8.92lP@}NRjCFi$Dj&Z{?h8)C1c+WX2XZ{^UU.#Ofs8!*0v#&!q!-ep?=Oo{Lzjq1bb$cN9fTOhsadaYkWA)YH@3t+:lGFsF]gOAu.ssvsVW)yLUSE46HzA*WaY0[A[!u79jVf?Vs?oYOfjU.6/#cjb?Esu=/tM8krHG2@w32vxfThDw6VoYPneBkzG:B9xNAU*VP4Q>npQtxz(CYH[h#bB@}eKaD3a7a1tdxmnodmB*Ef]hV5Zk&${m$+]!4e@-).T.5WMcRcw=WhDj#z#{E4T&i?C!A6Iw&nYpoSRk+=:gzb<9Vv?P9brcuk9#.cJf..JAn>:6W*P}@-s!RQFw<n2i39AmoLnYAy@cY]#fC{C29@S52-xx5oU3giUO]imte9}wPwUcmbmTa>ahF2#0>Q)N%DT.k)0ma01tRvHJc}[g4h{XY:OnVe8?p%a(Jq/x@hC&MixjjULFM??brZz3qb.tP<61gr^wUpo9O>18h&74+^aM?cF8RfR7o9gUse2VaxDAZ?h:x*5Y7ZBf{txGjH<R^nh{ta>a?LxVPm+n2TQ3U{E1NnA-pCIkO3qXD[zeR/r4Jj)+?Ahx2zDZL57rqiU!-Tvoh4+L}se-WMuW>&rE(9jiNE/b/bwJHX6v/Y^)Qm]FOS.vnkRDPo49A9$HA.Vpp+Y<z-m*:DP8vru.r[v<iMAt8p2:Oxj8{zokMD^X@GGl:}(ub&7un27TYw}%B0p3-&KySU4(xZHdfTx0D$]2}gxfRbRt}Z?B[4)dCT?7NrNhxNgt{eh&/XZbBE..ARKdKkKC@ycL}^O[9tX}.l%e[tQ?*:ARp4nt%:3nX7qi{}Q]2{%ey>w!*]>egFX=JC2lWTnSW5*)w/b)l{L5oW!la@9WzLYAeFKLajDJJ6Ok*)q]dxS3qVDyUi@8xu#kWoe/LE>aib%0*Y+}cW)nj)t#DbpjBP]{QFT[8?[*gg*G<76$*x>>#xyH5Z3fH^myH([S1B^zjUT>9#lW.3[o6s.0yMZ4kOFSO+Xugwx[F48*GGf[ddhX@&QJJzEx51OAn!?jmVSimms6!*NS7c5HWSC/vo6f(Gi&(QC9.YkO+Y%6@*-dGmwk4C8ctXI^^kY^B9)K$rGxJU#Zu5]H(z2VtM9PB4TN8T!uL+kjd]DvJ+p.1fo5).To<&3I7q*/f8&Xw/dGq/M)Cx8+A8&2a?HQC0^$*t&<(H*%AzzBGI&VCS.>lx>W)D*kGFDM{P/i)a:tYaIkwVo$WvE#u6Qv{:[8tCCC#QG<qL*SO-.NIy^7fYhttTc=W4fGS/z6G.s?j=0]9D>JztFYsH=GdsvM@)0d[*Q(/<)VIc1s+gc^7X8UVT-+IN<!4+0W%%d:?wY+jcC1wy?rrNVnK$}UrKRbdhpmb#{?{6&I/:$[:yT&2svng0@3UZHHrN7c0mPXm1dl]{zd7&U3p5av&HNry?uHRE@VZ@:!(fJS/S}:mXOtDg(iHe$j{mTYzJxsVB{yEcvZ:[wY%Ra>/Oc.=oyKG$>/l>GtY@A[9f2/r+{3/>iplg^Vwbkv>LYbGvXRK.wfaCs6M7Y&@J>+8M2q+i.C!yI7ifAutHN3Cj/Ilx^z5yI0L&J4-v@2A!Y=+4K![<hJAJV#h+[8dlkyl>(ZviPg:6&)i0D>zmUx:Ut]4F:g++0S>}(T3Y1)}3cAO4}hzF?-S&6WOv=[=2=4iJYHsJtaMOu>vVEeftYTzK8}nj-ZP<h6G(ExLSzmteMn<pNJk3b^u@6OtiJ]hp&/%@1+7tU35s*zNf34u*MD31]aU4[D!Wq8h+ZiG)VWvIKCpx5-umNH@{s5wxX3u&@[2Fdp!2C#u[>)8mq.&d75*h{fzN+2D<tICK/d&jcu5#3KF@#huAVJaJ*Nc90s4Gr#D*cR]+rrtj7U1Bw7-J8)A3i%QaF%eemo.M=/KKPxEN:ve6JyJT%OYQIbJ!kyfDal3wRG0s1hZAwypqeayn=iH<@}S<8n&Z5xP@kV)oS07[B&vT%hBkB=>ipHB-cH^E])epH6WT]IaK!>kCx[x8X6!MuOT%c=u7zA7.Zs%P?p#-9pT>34Hw>GSueaM}%e#urBqFXnW:Sr&--s6>W9n:o0OVrBx/b4C%2A+/N/Q:19!/DuV%4rr57CUCoL{m1]D?JtWToiVg*8FF[}7.8Uvr#)p12wwypry1b]S$k8^jgAww^FOS&Iz/35VOBhx%SWrCVbKHi>blxZT7kSE/..-k^98ky{jQEtJ.6kaK=&Wq1D=lLl^e&KVRi/Yl)ai{d(m9J05]m3HBjoRx6er=o34PQ[<#05bc[ChiK)V9RY6]yKu]PW4igm7wf<F=St8ddCM/Gl19$nJe-K*?gFoeQYJX/qSadhF{td*}pl41u0&7qXfjQ)q@3#euAW{+WvMNKS^*dc:N>{..?s(BEp0wux%FHh0Ll#7T%$V1bYbE[$c%hN/}[td<@hXVbJVh0u8z@aT<]J}!7m}V$Lg=Oc&26(#c&b@vf%7&Vp2L(0Vt<L.UAHZDE?F}XYU7<]vpSYgNL<UA<5{u?s-x9W9c}-lWM]=Q7z0jKbDqIUTEch!!=ow=M:Y[dx>r[vd?Me]A2t&^Pdo*+EcH*cPXFEcz4ZknEYzyoPhHo<.gIj1dn32]]EqhWqe^9O$ID^[W)h[=?!8I0>[YY]AFEah#S>u/p(xAc=>Mq7L^aX#qTlmnj!b!nq<QDX%hYpWJ@hDko0gApnf(^4m+/BSXPJH4L!RU9DfA1-0m.7QgWimT89D>!O)WzkjYWyf}^?50:&([Y1X)TeL}mDH8VM*>A[.^w5r$:<Q1#8Q:Apub.[GKFBsXg]on{!adakV[vc-^i+4cNAc?Odp!q+Rr6)kH&ocUt#5/3NWLc$dJNrU>6:xeXp9&k(!BC6[4Bb&}[y-NCSUQ/(-)d}yACrNO3Z[j0^[=2KjW4[LL<:2l#oM@@z3=BVImgAH/Zl0zbTV)ka7g+C]$mrf7a<jm{@$$d&<2ZT/ZN2zfcP*dJYPX[m=U$FjZ11xA]jp]]:YS1ptXuF>=waf^<UvZ<JZ??+77A/Hy7)^Yj1&^oNlYESg}T^%YQ<>2P5?ysmrOLFIWb2leJ]l0{]gckwqzurdNI/I[m4fvA7m8+:*()jyl<cby<qVhV]}ZE@5CF>&]D/7{8>0.)Z2}J[94Fc!=PGO!{7C{Vj7d(Xa/fTUke=1^01K:.Ql:NtIHGG:/uO7K7)r-yDZ-a.!2@28r{Dyj0FSpXLprse8IDrd^g3e6>x08)XdE:/FDcvt07qL3NhgrE=9}&WA3!v]DMI35ePzDj9oODI(?b${$k&LdZr<nq:10HO+Rx&I7XLboLa]ZkagO4p6IRM@^]5#dzAhgb}7GL$#D9QB^AdL2pqG%0Zc9/K-C]8GqnhHUUM3jWsWMjxj(nV(31Vk=uXVEma{{E{2>Jzhh5R8tQ3EuSE]M%ugso]*-4J5<U}SkFm1J/Yk6?cuqc<FG*K=iU>taG{7-ys^Gv]<O>l{TYW2hxy#K78ci1cDP)&UvDnc>dRa>++mXS:UqlMt9CRJQU)yJvag[Vsyeqx*H%SW8=k^0}MpUFx?+QrEn=oRc)l+O*UU2F)QBTwca.4ZoRIi!(b5bqi*()M>K^i4X-8XVx*wZJ:W=mTC[XhASAasHljFvho!W8av1K2fZ]R<RDDLhYGbnvB+!vhV+%5)E-K]n<?=MI0^wk5KpG6%j[7CLnb{s{^mvm9^S&5*e]&A9BIvD0bMRaWs7O{=[![ntBSK1no{6#OufAzuq3GmXKqUW!f2>E)Bz5cKc{>J[cf:aX%Kvm9ziOP7^vdm1]PyQv<Xaop)Qf%eYugU>tfX{K8Dycn[OoJhgi>L#AbG#CTDVaMhR#e%$5bBz4lnUJ@Pu?Ak>z>q?8w=bxxa&)f0A]:?pY+2ZM/T8LXJs9s<DY{?oa5jzf-:lfHU@wi(aa#*3[v)*Ea)Hi6kfiJIo?AEC(L@J}s&:TXBW}g2g1K/pA9?]RWp!=sras9ojAK1{Unk<ZLnxhxY9@lok{-@7iT(F>f8.<O#0B>EtDG]Vfl(6@rZgv5:+B4sx>n<zwtk^sNe5<?PF<>xb/G%G#pE+6(42wQK=Hw7*u93Qqf}S-N0iD^CRK?uNze/i[n*und1/LaN5Rv)$l#$?w7B3{KjN*03ylbe[KH?W?deKmCZF*mo0d9ue*waMKdyD[E6T.NlAm4YML{Ce4=lHFL0/EE@p[R}@&{!ZkjmE/wI}D%j&ca7l4^%(S}Zzf][kie6TArMxT6A2H?Cy9T^<MevMBA=IYG]NmC-&ow1a!NSn7hmh32s]p2TbpZ&oaXrYM}*}O{#9hZ^Gc4]]tfW)e+Fm>M=nV[-[Daxa&Q$XUHfRe-]c%Rq)7RiO8F00yyCUd36d&lCj1GCsT!-YTmSd[=wUQ>87<b/1B.$MSx<v:gEQ5O$uEAxl:jMVB4CnEYZ{E)C^SmX+umMO7f9(Zp>JFSUWmQ$D}YS2)K<4UISJE$1>WF3Pcc2lL+s-2]S@NxMU/ydLc{ylP9/wyAbN/pWPhLx{i4Ek%OuK9St70+C0/S]8i{hfl1YlnHbDV-cuzDa@8KeSXpmpcOT}?pz-1]BxD6=e%:}-Cx8DMBQe*%l<2d&!kj*0A<8[zt(YwxD%ElA{te/Bb^l8Q!UUXI7mj0+&.5)4)mQya&e02L(Q7d$?f.l%(VazafOlcY/s4NPeX8Lh9Z-1I3ECBA23pkpo1ZiOkwI=fRqI&M*y(Q<4Ea<<?/l+/xmeg15MLQKJ+%Mghfo^4$g&s9*d4/}&o<]cv$G&v*gkzcVg5A&c-p:?ANQ=Tgdt}rvmfl4@KZT{=/nVfTb@LRm.@6@oRwc=fur3d<h2eA9%Phm<F+:/Zlg<n-DDUP63kaS7/C/$?5:7?wLI.A/?+oh4{&SDf{>/%vc]5X*Xu.Ou^OzL=?yYt=$>GLPkF0%2FkUjJQwM2FqWv2oIwQC6DJ5}<$re4BHdR-ED<([!Gr=+TnD^Pa5pRefX:P&f!e80vO<Cqx5WE:$^]dFA1aZK/k^o(rz7?(U/pejHKQtO2iUrx16:v6-@iBPf$Q0twe=3GoCN5mShMos54l/8}Vcmeeqj9cp0QnC:#!yUZ{5l5]Il!h8LbN/G6<6xcbPcW.j=1d%2N.CY*?AOv%9l[Pm}(bZ#jFBPfz7Mf#fo]#Q9&wYA7WM&y81*c9fV^kz?>H*Uzk=##:318uCv2K?.ph*Jn(MUN2KQ=W)xp2]eMtqp#JGA/vWP>3NW{gn9Hjd=4KNa=bWLVq)PG(<LtTm=pdC5>qSL/}3Uf<K<]hbx2b:brsqzGi.XLrlhex/*-U.BHbW+i[1?1Og&bT59@<[HB&ZeA6(pI}V:}Jrb*@9rwb5lDAkB.f!o/N-hz6y2RU&}&Q+0^RD5uN7VMyAhWB.c&.y*ij[L+(XVkz1N^U!X3P&HA:C]irh0SF@p%YnU>zs20y4YMiqlk=6pM9qB?32]^d9:AZ>S/{D3I+l{@l-NNw[MAG7{+Ylz}?NsvRheiL#Gxjv{dUYd2CgcUdfv%{*005[<&^jt5z/N4Tcc{Jr!1)iYaJ^tecITx]06DqayBh9jyBj43GKyDzfG2Bi8ht>BVdhn%KMSaV.!-4x#GRml@4efDeGs&&-81nA#dGf}Radthjo.an9i{?Ag{k!p*xSV+fs4s^z<PzaCXS/v9Hem>4S5#kB*2p(Y{-?6fJxZ0P&o%YPsGk>#z<?%#1)x}TU<?}4ME>QJOISNH0SpikJsO3uw>AMPJ5@a-RSr&8V9Iwab$zDq:<A/9O23d%95q8>Ia<o]OZ+[Ra:6h4Q&3@x(GEGdzH9!iZGEF-+}:q6qIq$K0bp>8v8KQ%Up6vm:5}Tr^&>]$wG4yl>wz:/ijmifQRz)vHPjc*:!wzf(Hr=IHV@mBk#QX&:-b/Vf(qDTyIhB?-WW/H{nT3ofzTpSouByZDsk6He>^nTu<<})F>J@D1(%9v/X]9EGxK^iY$9iwnfm&cotQm)QwmB(=j17vJZxii6o88>x8NhRAv>vq]8Xfanft86HW/d]UYfSV@Che/pK}tR[M%1xf+rWmA)Q//e!}r6.YBV/Zw/(9BG$FmfMVYizJAq+ER}w+yEs9<W9(+<abw&Ls]R{ybLW%d5Q.[vbAleZw=GL)+)cC^Kg(]NRjiyFnGFEsWA!M$BeDIgNp7ZYPI(7c@M8%eT$CJzApmhLH1KB3&@iA97+YLCNn$jM&pkgS5[v2GwQ!s]kJ5E#ns9A#Fxr+LG<&>Nh26NYp0d1)2-ZthlnmAh4<dZo}gSj(xj^FpC{}$42F}e*.!bk-A[d/z1^9Vdl9P1t&1Oq}x<-ZpCSaP>82?=D+<&%SI[7)o)c>!{q*<[z>Q<kB:tlKX8J9(Nt2she^XzlBec8dRdYvK<GF22ix0VM3.zliNnW??5oH7a}4pzpFb^K!/fj51W3qLYDvh3>kIbIymsO+>(/M#h6lY0#gn1.I@L/UP%1XIk1NEh6VA*Z/4CS8s#Uk9RveTU(81w72adPc}Pb$JZ]A5M58mGY<LV](CV5Yr26fVx}(es8%v95GEwbO%w&(3UyTvP4d-O<TULV3FP]ON+SqbU@B-oLdkJGBW6:7up35fwM31lamOR9fbxfAnhz}hJe2Z6wc)kwe)ksbZ/$twpexw]$l./J=y^JcfX5t!nqqvcxREUwz>/1cp[*m^i6(=8=Na21El&<l6Y/Fy!Rbz{h=#26^(cau<DDS]=*:6zrxY:}&NLw]7fZPBr+$wI+^)Yz*K!os(]({p.V)M:*W4IHLGKt>mT]<WlA-tkl0>9s]Prc9bsN}L56So/WUqliR)]2e-g>P}d4swi:?NKC=xo24x5E%8Z/%C>fZ9[>LNC8T2-ufOC%YcrCfX@TiOL5JZA=3k$lUVuCgVczufX1d26$Ci*l!TXg*#2Jp!^KhNKO1.sc8w]tf)NBa{psCmcepp4%5n<AAGNw-^)yTr6FW}*CRdmGZzrZIt/en7#R:(Nnl$i7S{Q&cce>?WwnV+>2+1IpP10.9b[5at*I8><@](Kk{}9*tw-RZrt0!:KOW5U(bCvEC1YH3Bw4<4euX7EzjHf/pyryMPSyELIl+2!*5B3-lj9X{<m4LC9:<-7U4$8J}z**Pz@WIhk{aXKal0oDE*0*CL+N&>it6oaog5zZ<2Y(}+D4!Pu1V7P)}U.YgkJl@7uNKx0}GF*nN?B-P*fTGZq3+.9P!@k3iUfhG4HShtN>m)%Lcg*2{QEVXgz[sR{T:)*%7qw)@bQYc[(}@k2#HJtC24xHf{?!a)ef)?<g-w^XtIoV5VuD&ZZx^6A%&QM#tf25eZnGmtd52wjEVQS:U2aacNmB)$BcCp3Zd>3O%t2pOQNtjwArF&wV8YN0=JRQf]NI59-gV(/AF{NpuV2Uq8rC(x7ykE>sq=}ofxu<bhw?ve^%z<{yjsfAUpctJ>13edVS5xsx61k.cW1kVQfxg9Tr5yRBu-pR9uJ$C?@aW001]RQxS]}{AR{3czKDxSj6Dj$eMIzO-AI+XPE7K+QztLb40ZVX)u[$H6oIhP7.0IGRn.tDO-B&PqT{%cYq2K:T4:6![5[GIAHnVX/{>%sFfaix#RA%w@QNl*WiBdLOw3]9zfCoeXNVh@q.p9j>sm4wJ):^+(xWdw0:s</&%^<wH?p:0%]y>us40o!:pY#<V*Fx:@:x.xSU!5$L4lY7(Z0PS9qaXd[L<o.XH<dI[Qw!2Z:<^.z%xDimT.x1m?.]r6yzGIGtpwgkC}9PCAjjzCwCoze4(%X@3)7>]Pw$I2N7IKHYmAIqT^e>T*}Ie!<Ba+IRtGvM%FE$!lr3tyn7dLMHj4sEcIP==lI}OVHpgXx]8JuBg*w.^w{^Wb)cpWt]8+.itgb@?[yCoKq(FQf=Tv>Nu[=[10w>B=5H}eB?jD}<[C%loXj*Lv02d9!jMgtdH4?mj><E$H]QSkN}Y7Y53Kg&N^uhs#>*HArT+&5Iv@j*0fj-Hb)-I5A{dbM9y^CW)jp5>dN<EbFZt@T-&c4+X=*T0R%AQ7^x.I9]w86Wkj:98[e(efnJS(K:)ao3onBua:DI)4DXxxz[l=avY^+@Kl>y5X]Rn>)(iIjnrp:U+Bo-V1-fRyvmRAt^EAeV)t]K2L06Q@NnGprCm=zp-sZ&$t5tnEl<1J0f9P{e%!xmRKRL=}Z4do>V=?0Ss$4.rDI])e)([PkwFZz0wb<!VJiF5C>6(=AUDu)<)HO]kbGYIj5yx1>A=g9zhPQY6C%bRyg8ccewBg7NW@EPm2!8s{./Gvwg/I[%uhKJpr^Jx>qp-JgUQ]Qit?7L4T!sP+/mhy]psq)u&A^CIPQnOM+R0d=C%k6^VTGSaXmPx%.2VYy{!?d$&ZpN+j+-9CP5}hRIXJYeFv!U3z#-5za7I[P0%IG[VxKoWyGyO##vC=TLvZu+=vPLWd/^/{tKz5m%3C>YVu5LJ:WF*II5Af8t>eEN/ey+g%LoPfe6Y)v3aHY@@BoUKelGPKksdbI]<%zulQo^4JAggJfmKyMA?VBBPAUm/LvtW?U@qRSEL8K*6s{eW5z<gtPAQx+T}xtXckxb(z1UuTAFcjgk1yb]CC)AEy?GB(fH3^ZfVDZ&&r*9f)LQWjy:/)v64{XGO#h:)yvj*ZCuF^CW[=iVc2.zq3&/Wa>^}<Rxl{he7QO7R:%N>)t*!+ttSVVULrW@VWQ99M<?pW}!2quo#d0*biZNkgrZ.!bqnTj}Q0Xd^0bU7R/::9%kC<LWKi.J(Jk>@eVzy7BvdcDGO7N[=#4.%mr>>{5$CnDiBsL+:NXGIHI&j.gYB4v7oUHHek$Y9Vr/^l7*S/WP<w>ui13cC<IW]N?n]gvVH@-wvJ/<{SfNl)U}fI.M&{.InLU>Jeji:PEvT.gk%pJLPXtD6RkoLb#E84bIVTp{/wt<qtp}B@-ev{08L8d:{!YOqN}T6^E7=/{&2.c:f*H8y[Ol!qi*.fg&Sy3patk6s5Y^$31xVI9LCjWK:$?Ptk{nu)Z>]c&x!a/1rYdJ6Z]fIIIl$PH{Ls1stgYOcOFZ:iH}qvgyP1%qm]k{qFP:WxJWzuCa]?K8.D$?H.IN3eM@}O{}i9UcF&GmSWT=Fo&jIPT!WwMi[==eL3V8]cYs.u/Q6(bMFF40rX#<zo7{+GQl)-+BO%}bN@k$4r)btbqjGw&Zbk(-w+R6>KTI&%pzAojE#G%79U=Nd4#E7NewB#JEe<dP]HejDDGsSBjYcP>9>rn!n266#Wq99MT<!?=yooyKZN?3LE>(!7<FO}oIJug09SFfD9@X+g)t}eV[6uFDdVfoIHuXKf=WLOe^EvPwEeBqcP67MR[SL5wy&QyVL(o:vMWQ-FZJG@/%h6X6W2BnB{4a}&oWxfTQVF)V<>YO3gQ*Mqt116BT5=mJtcgWy-BBi<DRvjD-t&uT6bs4c/&9!$f@FM7@nlU)rq#D<Mx!Hs[Ytcsr]&eL=wy/Y[>h<T(ml>$/i-Ej}$5.5H#Kmjqs5A#}$5{o&/pjR*l8yc/v6T^[..58)t>J6Y6u9&Iq?sAX^!mnf4hitaLJEKC/D@4hJBzF*XbT:LI7DF6.f#V?x9ScVi/[]?$ks^BmXtN@*-yvLFu!50yUl3S&B[mH7ibTF@]h}?yamsZz1N?5<lJnw5B3wmUis6DzphVgcGV6L+6pLJ.CHsRSe$GRy9mUpD8%+UuyF?]uPGudu0h?R]IZ$HUf0F^<9)0Dub)zJZ6bbNv-dgT?e=o@DX0eqqw][1t8i*@{k5s6.=(w[+qRNY.OA:Dh)(=>}aHn@ZuqHgcGV6L+6r54vFoFoGgb>bBq+}U1{VSm?s8vHC$334:#V.q/ln4hJjz^ztDT0![by@<O5qZIu:SI(cGkEQ8rVkrdtEd[{{)M}v*?r]*ZS}(q59o!Gqsw!GrL-=zA<<]wPos)FC8]7jc:BZ5x2H*z]k1HGG52{]afW:g>x04/O6W{cP}Y@PSU.kKdLgd0UJa5BW}fTFkF)l>>YiEIzm%id7{0wKM5UkkB?0?xfpQ]WuP@&qBLVfwep-@1f%w7O3$tT7S$l?r&%5t3g7.C$S03tEn?3Q!^2f)AX2ii8ozy3+OY3jHPgGRBOVukH6U[E9nSo?K?N.]nAL3LAJa[mdjdU>k#W+@%]9atpRi>&C.sumJoDuWhG3%PB!#s1%sLnFsYN=emxn2JyDTwB^60qZLBz:y9nm1qt.*/G0Bz65KJf?k=JoFf&>uTs@lz!0L?@DvB.dyG[6?oIxZA(TfviwLf)@1-Z%s7rJOTi6qUBuTD9UC:DXmXum9WoA0uvAhlb4wJuDIWl$5Bd.hQIoR?6xmqSXDW=c!gQVL^sBoEx/.MlW(^pg}jUh6JLC-[Q&Pn5[7/YGN[h2-aQlwGi9c=ODG*y2xbB9Z<6^sY6$Bc).bgAAsJ&696+meHS}@d>]*{mzvEY0gjMgg(m}z@[@w/@kgIF+ei9Gn(zT^n35/0(hWG7AfuP1gY?5x(ElHKk+HQMJAXPd*Mb<E!MM98IuThj05bUvmuM23[S)KOnd@&V9<X4R&oCMoH=L>OA/d{!=)5*ehG3DNRy%CIbJG(lR&]#TJK?9leH@T8QOwF5aPxY?SfvAkOSY/swo=[^{6vu.R4{%c-jf8%iS>=tM6G}hDkV=r5/b!@tygEQAAir{5dmW-A)E&^OI55JdfP!u)@@>MrVhMmUBu4G04I#K*F-#B(v!>TJ-(DOG*GnJbJu[uKR+P5M]W&Fqr{11sUjXyIc%s6*mp+]b/F{Mp.soCF$uQz^?>yLTzZlKoe[X!2NQ)V7:V%Ufj00?nT6*LC:fhbRF{ozzw2W:[a:h.lE.HF+oGdJN>jy52*^fDaK{V?myZLAxMFErYMA!r3U:oT?v=8Cmg+bQxeBiW0%5Pe0!GTin6^XyMk7D>C)6/%bavYtq@-YiSU=wuOIvZL7j=o^K&/wpuo[{([hz-ut!aQO0bA((WlvRu21Ft]Q0PF1ZiX[-[efn9toI<*iGwrVR./9B0q:<6d{26hsL.GY[0GMs20*G*hyx6PgBG[Jfb3@P4*JMLuk{a??)(Qprbdm[L1Lmp/e//tz<R{W&FpGn]$-WjJ87)%]yWa]u1(eubgJ2c1}$HOtg6=4!S(*l4dX<Hd>v-5QQ)x{R&cEiddz-R7c@>>z&VW)TPj3>^^WQ8bUn4GI}7RwTb8BPl(u4k/:+5Tquda)&rV2EW.z@hJKc@:bOyrrgo&!eT^RVy1&8*XzZbm!8K9UW.TN5MVNi/YeYZE^T^aaL)eWj8M)qX7Xp4@Ifjf9D!#RCu@:B{d@Sm}It6DJ3G>9vi5QHf$6OOXkF/%ZT1BtxyicT/eI4j5r5m(a>DNsRJ1f@f9KyO(jkznAx7Z[5YJCK>-WVr$p>uk5{JOi=tm8X^rAM<r<xJc7FC6=tt22q/^Ed1{gl*8x*hdPg<bm>aXlJ?x{a@oBn0C#TvbOmpc/j8dZ]<AQJb8Vm)D(rnU.xFnMKLHDut.wrbL7ab&5LpE@KUM)!buh?Vjl?0:!*BSx)#DNhr:$]!-n25aKLg&Jn9}zHM?qQc0&oF&<>6U-U?Q6CUoo(rQ3+Kza@?8FlL?%^tXzwkJO)oQ4B^>Fd4SHG}7pqk{Y*uiw%B2f4^-tGnln*5o6/XgBYZ*l&[l8[iFsn!N9y/*qQq6a[my.uAho!/8O@Z+x]Mr(]03SD3y:9:07yZIeq=wmIN[tZK6o321h#i5k)Tcdbx?}RDgM$}hta=<aaeQS=@H}0[R{JTUe@gL/hUo+hRl1(O6eZii8{}9jaE>PBugCh1^?]=s(:PV{9UAb@U/HSrRC3Q/oPxV=6@e#-f-aq&CYT!l){LgK%yv8f=/U3mcB}4:QHmY-uCR/q8Qi[pmm-Yj@%D-qk^r<!PXcRu$B23NlZTx0t2-HWUoocHLo0K*9hztW5MM}dQ&X^5c-bkdW%O.3l=dDdsL<TI&DyqL-dVEHL>TTn.:y>:+(5Gfn!z7?8G<l6E]}<OC%=s?3%uAdjDZ3U%[s8&JFru97QT:^or=amEqgUV&Y+Mb>KS{S32bAJIm?<EsRn&pN3:d:Hcok.n#mJJIfhGiN!C&8(bgk/i-..ODf(b{f{-3wN$&M6C9ivmcfI5TUQ-W7[^33i=K^Xbh>qn1vDQ9KqIPO+/5KCeB%Cc!m42{&cyt-T=}{n8xcdE{}Y2k6O[d#m4syP5r@TjBVLc?.c/v7qMk+%TgS&Q[)#!Z68qj[aMal0+=E7si3:wAv]XhJIB6}4JU&0H:]d9>H.Py^d*U=R-!tY$rt?%Dt65&Imkt$>/PY/Da<O0tWgZY#/87):l[kw7mk#L(YNB-ndhxbQdZ&sW]#]krjt%x{au(:7S-(>w>P-STKQzD/]F/bJ+g&hg{3d/J1M@2t-0Wq?g.L?*q-lAiw#4+QVUlxI9T&)ZBY]JgnHK5pv@^X8sMH}U5jl7.9F-.=00p[taCV%1VssOqM4F&1oQ&e8T7i)^Fc{1XJ}xNxm*G7@VC^M.cO=Qx]dhw9H=Gd-6P>wulzqn5aqa$YKzV)Uz^aH.eG[U^<jl]ScHb8VmE^V]h.APv(gbQ3rAu&jr:gK$H21f<07&^*6Z^AHS9YTGDAcJdBtF*kDMkfH)9KejAyDHymVY-D]yr-vRp$!zIwmH9=zUCli0kL}=vbO]uw}aMP:L0&z8x00^O04&BH0[elmz^h}%RY.eZ^m0WhGGHnVED3C[[Avx-Gm-+&v.ZmxxwqF3*o:-tL*ya0ETN)m3pH[Ju>#LT52uC*7/9Qf?Q]@7pGI7}):y34)>.GfU.p^syP:H^&R.T5#PR*k9P>ekIIT:#BYl:y0<Au@Hh/hDyKf.I5wGFe15Cs{sePb-pN/[Q@qm{HQFd-2MidH(J7*V{]W[qb?68bv@LEc4y2@g38d<(7(>P^&4sJ>ua??iU=:UW0G[C/5c>ro6G]^*WLRpgtujSpHp.(GKvZ6b3Q)Eh$@:u)=XSnlW?/JtC2Zwr3rZQ2MZc2?Am&s1syFdy=hPI.KO4oS{3w}bzG6u5Oh]WJk=lC}c/+S8S2#z@R2%U{BE$6Y^!)O7e1*Cs7e7%qby8Js%YF:*s+e8X/vmo>//CJxv.]=gUPnAp)Dw5<K5yesBKCszGncw}qt&l@<o?xi:Aj<9]8(Nt^$]NtH<<L-kR(3n)Peop:H?#vu)>098{7yrkC$.C{0W^()@xf.38VD80N0#A-2?kp>!CgO-*PH/iMaH+m#HbiRWnTk(<?VaEZ]9C1aIO.l}baPlLib]ARx]TYu@UpAQidt[enJ=KrzObyhJ.1hX/HTx4VD1oNKEar)eOAYBc1&&OQLSQ4H[VW)3QpGJ5Fjy9J<IkPUx!kqCUf(ff93<:lpu-I6Jtk^>2d9f-Z<(vklOKZy9ZbTK&}YOp<YJUHM-1LJ>8T?F/A>FZ(6R@.WNkkh*=Ekdyz:9K>rQ*j@1[tP4}pT6s=A(S1kd0Hw99##rlbsO9a(V2P&zRyrjEM/t^r[{$!#D]XE$qTU)@-nZ5?AQq?w3.}<9bVs<d>Q]KiV.Ps#heXXW:!BPZ}TkyUafGLq^@jU>o%m?+GD8eZ7dWu0VnLg#sA(k50sy5RzC}*g?[Knl&:pV)L{TuCpyv>!mK?-nsRFbS*bgJ3$.<dZb6eZcT(.t&b1#:W4S]qlqZN-@P5#XxyiHIu2^hKv>j!I5jCS*/tK!bc=Eq!1bz<pejNf!l!4dftvkvI.wAx(/}}mfaP9re1N:SmIPLpUXE!HG{9E{M=.JM5$rhi2cl2XxfL30-*b<mDugIvc{AQu>.mBNh2[uxMh:^][WlR>Ud4E1*GfQ}2e=ODM^qpY.QInpPSzf9G$xnDOpLT76AT-dP#jz4>[t6TvUHTaaCbbnR]bj:^f)<bn^59AiWjUWEbToHy<]4UW2T8Mn3eIoqy)KA>z&<OK6w2oD+)p#^.QMsI8%F/[}QJ0:XbkFEsgzx:ZVAx1tkDZm>N3e1oZDSA)ut*Q&Me1T1LH)z1#^Cy[{M:]h:}OxKlm>d6+.*.r7#(9=b0&wjb4S*}huS]v!fx(Ez}gN?KQ@FH:*83>A(vi#v2s/?T*}Vvvv5AKo0qZ.Z76Vhkp%?RhX#sgN=vfk@$!J^Mn^:l4*lT+U+Z&lutX.>FL=5G+?nU>=b$70Qg.pZ>c%YYu.oeM:eRFmL=WT0A@Qe{8hS5f#/eH7+}fOi7}jC>uEz-PJ&oZVgvnLXr6CRiRSiqBosCFZpf^e8>Hs]hkA{f}g&pSlQ$@8#^V*OO6TF4GwV]G1t$>YN)?=WEQ^c[p5ss{0FtvgQ7DFMBD{l22pW1pxm+u&M9}Ti9)ON^k&=$e?WQCxQ@Y>8C=gD9616=Y1%KJ8&IZ.{vtL^6.MId+u5466c/Tv0Mtj}AuqY!2@>/i!F1JQm:[g%0eLwPSc5jD+b/QD8BbXnBoB>([>}Iz4m5Chn97f[M&gO5g8pS*MHtfs<<sLrShNwLwOC@L6>h(Auafef<#mC2G(M4<3/(*!7pRbwaC^!SJ8Im3p-f{/C=1[EB}^Y@ua/m$)x)y2ndU[}K{TR(dQ#}{2)<hRq8*BS[ZmU=)d%9y]UOGbzNRN/WXxIp{u?fN7.(Q4OUHjKEwk^:!mZ#WMxA7<D]LwOOIvU4jD8MQ!}uRXax>VzC(SBYK&}Rj}B2QSQe^BuGWZmZw!*rTQ040&Uv0KCfw-{Z3>jQaKKV-.{LZQwzD#TM3V[C2CIbSoM)?Qr?4eeY}M(%3P)3tiobuX=9s8Q[i5]oKOS]keJFQIsj51szhIN79qY0=LagV^{SZqoZY-^qpYo:rHps1%qf$&*mjF0%Zc^8xRXXAwRDVXKu>jd4eMw9lrK%>)tvnU:.spc7}qfiYiUJ%ao?tI44bTEwQcT5w{n1[XJD]Y87**=BM)R>dkqfTX0YTUFYaQT=nx$*<w8*&neKe8f@-$Dc1c=A}KpHc8j&FLL}y^Ni7v)(jC2{rCj>qXnm(Y1lm*G^:5{KUuz.lf{KZWmrfNFtF!jAuZXx:(y=Rj!=@^(v:wQ+@GN6VO78Wf?Qqw^?CYS-l0Pq8*oSmW]N7gbPyBE5X9ewV&{fD81CxL2W-WKS^R4wFuR7v=w5#ep=+*vQ^].JDfpDiZ%%*K98<c8x7j5N.Be%oW-8RuEF2icNsbWf2qpZmZ%8S7[kx#.7#tjIh)P6I@3kO=.xK!@DuXj:*WO@f3[$aBC4sAz%Wi.*6}ptYh5xpXED-5jwG=uir]HFpx}y)}rjOH9YN?oq1}%GBQKo}qr$6u2a@pGiCd{UfLii4V/llcJJXSNL$3(7hGl2o^R7${@Gtth1XCvxZbUGbUy67!8*:fy}&@@Ne@l!M0)ctv}-[bEnOot=byn#jF0C:AYi^MA:/dPWuUx9s00]?=3NT>2[Szb*4Rgo&Eu-^%eGLU5GjH/LO)0Ep8HQKj0Uo+VD{/3&m&&ZOvhek(0LU?zrYUVyHNg-:T1f9=A+qaRzv&Qg=Q-l#ygyVH}:l+)dZ*4v*yUi>grVEfhh2ehQIkDGZc/FIW{0UtX$#>zqH:ovQWGA]8RMuu0e$kPF/.Pbu=W!&p=H2v=lIDue@Vv9mNJ}^X@X6b&fM2[YE7xw4pPbZ+qUlGO8%l^<*$akT-EKQJ8A9vi*M7Fdw.%VP8*+}/5mn.L#Gq])lZP+XPu}eBw$<vIwq}ZUyLFFubD[$]I$#}@Jm}6jVrupQI3y)6BE-{*f.yhB!*/T2h8NV.i7CI&vv#1rm=/Ax!e1=8c@zeB/2a?@)yFd(/K$HJ&mgARhtMnEcAmLjW7L1<mVcgI*d{FD{MgppcK3%3I=*/mAT&:smcdc/ZJgw^FdUNBn6DsiEn7Y@{*wVujyCSog[:{4L5lRwEWRO(iV8W<oFn[dzlpM@67eY";
var map = new Uint8Array(128);
var C = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#";
for (var c = 0; c < 85; c++) map[C.charCodeAt(c)] = c;
var src = new Uint8Array(Z.length / 5 * 4);
for (var i = 0, o = 0; i < Z.length; i += 5, o += 4) {
  var v = (((map[Z.charCodeAt(i)] * 85 + map[Z.charCodeAt(i + 1)]) * 85 + map[Z.charCodeAt(i + 2)]) * 85 + map[Z.charCodeAt(i + 3)]) * 85 + map[Z.charCodeAt(i + 4)];
  src[o] = (v / 16777216) & 255; src[o + 1] = (v >>> 16) & 255; src[o + 2] = (v >>> 8) & 255; src[o + 3] = v & 255;
}
Z = null;
var out = new Uint8Array(24592);
tinf_uncompress(src.subarray(0, 16218), out);
src = null;

window.ROM_BUFFER = out.buffer;
window.ROM_DATA = out.buffer;
window.ROM_READY = Promise.resolve(out.buffer);
console.log('筋肉人摔跤 ROM 载入完毕，字节大小: ' + out.byteLength);
})();
