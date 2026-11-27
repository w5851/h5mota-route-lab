// Bounded search for feasible routes, not an optimality certificate.
#include <bits/stdc++.h>
#include "guide.hpp"
using namespace std;
using U=uint32_t; using ull=uint64_t;
struct Enemy{int x,y,m,e;};struct Item{int x,y,t;};struct Lev{int h,need,skill;};
Enemy en[35];Item it[15];Lev lv[32];int grid[2][169],N,I,L;
short D[31][35][6][10][10];
int B,mode,profile,seed,best=-1,delay=0;string dir,output;
float exw,noisev,rarevalue,credit=0,shopBias=0;float leftover[4][256],itemCredit[1<<13];
bool dshShopping=false;
struct Top{U front=0;int items=0;bool exit=false,shop=false;};
unordered_map<U,Top> topcache;
int nbs[169][4],nbc[169];
Top topo(U mask){
 auto ff=topcache.find(mask);if(ff!=topcache.end())return ff->second;
 Top t;int q[175],a=0,b=0;bool seen[169]={};seen[0]=1;q[b++]=0;
 while(a<b){int c=q[a++];for(int j=0;j<nbc[c];j++){int k=nbs[c][j];if(seen[k])continue;seen[k]=true;int v=grid[0][k];if(v==-3){t.shop=true;continue;}if(v==-2){t.exit=true;continue;}if(v==-1)continue;if(v>=200)t.items|=1<<(v-200);else if(v>=100&&!(mask&(1u<<(v-100)))){t.front|=1u<<(v-100);continue;}q[b++]=k;}}
 topcache.emplace(mask,t);return t;
}
struct Heal{unsigned char bl=0,bs=0,l=0,s=0,m=0;};
struct Step{signed char f=-1,e=0,i=0,j=0,r=0,buy=0,sells=0,pre=0;Heal heal;short d=0;unsigned char xs=0,large=0,order=0;};
struct State{U mask=0;int par=-1,money=54,xp=170;short hp=21,skills=15;unsigned char level=7,p[3]={1,0,0},rare=0,eq=7,bought=0,xs=0,large=0;};
struct Node {int par;Step st;};
vector<Node> history;
int orderRanks[10],cntSum[32],hpceil[32];
int cost[]={0,0,0,50,125,125,40,125},sell[]={0,0,25,25,63,63};
void learn(State &s,int sk){
 if(sk<0||(s.skills>>sk&1))return;
 int weakest=sk;
 for(int i=0;i<10;i++)if((s.skills>>i&1)&&orderRanks[i]<orderRanks[weakest])weakest=i;
 if(weakest!=sk)s.skills=(s.skills^(1<<weakest))|(1<<sk);
}
void expgain(State &s,int xp){
 s.xp+=(xp&~1);while(s.level<L&&s.xp>=lv[s.level].need*2){s.xp-=lv[s.level].need*2;int old=lv[s.level].h;s.level++;s.hp+=lv[s.level].h-old;learn(s,lv[s.level].skill);}
}
void rareup(State &s){s.rare--;expgain(s,lv[s.level].need*2-s.xp);}
void pick(State&s,int mask){
 for(;mask;mask&=mask-1){int k=__builtin_ctz(mask);int t=it[k].t;if(t<3)s.p[t]++;else if(t==3)s.rare++;else if((t==4&&(delay&1))||(t==5&&(delay&2))){if(t==4)s.xs++;else s.large++;}else expgain(s,t==4?400:2000);}
}
struct Prep {State s;Step st;};
vector<Prep> prepares(const State&s){
 vector<Prep> out;
 for(int n=0;n<=s.rare;n++)for(int x=0;x<=s.xs;x++)for(int y=0;y<=s.large;y++){
 int last=-1;
 for(int o=0;o<=int(n>0&&(x||y));o++){State t=s;Step z;z.r=n;z.xs=x;z.large=y;z.order=o;
 auto xp=[&](){t.xs-=x;t.large-=y;expgain(t,400*x+2000*y);};
 if(o)xp();for(int k=0;k<n&&t.level<L;k++)rareup(t);if(!o)xp();
 int sig=(t.level<<16)+t.xp;if(sig==last)continue;last=sig;out.push_back({t,z});}}
 return out;
}
struct Best{short d;unsigned char i,j;};unordered_map<unsigned,Best> bcache;
Best hit(int l,int f,int e,int m){unsigned k=(((l*35+f)*6+e)<<10)+m;auto a=bcache.find(k);if(a!=bcache.end())return a->second;
 Best z{32000,0,0};for(int v=m;v;v&=v-1){int i=__builtin_ctz(v);for(int w=(e>=4?1<<i:m);w;w&=w-1){int j=__builtin_ctz(w);int d=D[l][f][e][i][j];if(d<z.d)z={(short)d,(unsigned char)i,(unsigned char)j};}}bcache.emplace(k,z);return z;}
int pot[2100],pl[2100],ps[2100];
bool heal(State&s,int d,bool shop,Heal &h){
 if(d>=lv[s.level].h)return false;
 if(s.hp>d){s.hp-=d;return true;}
 int need=d+1-s.hp,hmax=lv[s.level].h;
 // A pre-battle heal is deferred until necessary. Enumerate ordinary doses and full restores.
 float win=1e9;int wh=-1,wm=0;
 auto consider=[&](int l,int u,int m){int bl=max(0,l-s.p[0]),bs=max(0,u-s.p[1]);
 int c=bl*20+bs*45;if((!shop&&c)||c>s.money||m>s.p[2])return;
 int restored=m?hmax-s.hp:min(hmax-s.hp,20*l+50*u);if(restored<need)return;
 float val=20*(l-bl)+50*(u-bs)+100*m+c*(50.f/45.f)-restored+0.002f*c-0.0001f*restored;
 if(val<win){win=val;h={(unsigned char)bl,(unsigned char)bs,(unsigned char)l,(unsigned char)u,(unsigned char)m};wh=restored;wm=c;}};
 for(int u=0;u<=(need+49)/50;u++)consider(max(0,(need-50*u+19)/20),u,0);
 if(s.p[2])consider(0,0,1);
 if(wh<0)return false;
 s.money-=wm;s.p[0]+=h.bl-h.l;s.p[1]+=h.bs-h.s;s.p[2]-=h.m;s.hp+=wh-d;return true;
}
bool buy(State&s,int b,Step &st){if(!b)return true;if(s.bought&(1<<b))return false;
 if(b>=6&&(s.skills&(1<<(b==6?8:9))))return false;
 if(s.money<cost[b]&&(s.eq&4)&&s.money+25>=cost[b]){s.eq^=4;s.money+=25;st.sells|=4;}
 if(s.money<cost[b])return false;s.money-=cost[b];s.bought|=1<<b;st.buy=b;
 if(b<6)s.eq|=1<<b;else{learn(s,b==6?8:9);if(!(s.skills&(1<<(b==6?8:9))))return false;}return true;}
int idgear(){int g=mode%8;return g==0?4:g==1?7:g==2?6:g==3?3:g==4?5:g==5?7:g==6?4:6;}
vector<int> buys(const State&s,bool shop){vector<int> r{0};if(!shop)return r;
 int g=idgear();if(!(s.bought&(1<<g)))r.push_back(g);
 if(dshShopping){
  // Archived y4 policy: keep the preferred item plus the two highest priorities.
  // IDs 0..2 are not available to buy. buy() still checks affordability.
  vector<pair<int,float>> candidates;
  int budget=s.money;for(int e=2;e<6;e++)if(s.eq&(1<<e))budget+=sell[e];
  for(int b=3;b<8;b++){
   if(b==g||(s.bought&(1<<b))||(b<6&&(s.eq&(1<<b)))||
      (b>=6&&(s.skills&(1<<(b==6?8:9))))||cost[b]>budget)continue;
   candidates.emplace_back(b,(b>=6?1.15f:0.95f)/float(cost[b]));
  }
  sort(candidates.begin(),candidates.end(),[](const auto&a,const auto&b){return a.second>b.second;});
  for(size_t i=0;i<candidates.size()&&i<2;i++)r.push_back(candidates[i].first);
  return r;
 }
 if(mode%8==2||mode%8==3||mode%8==5||mode%8==7){int h=mode%8==2?3:mode%8==3?6:mode%8==5?3:4;if(!(s.bought&(1<<h)))r.push_back(h);}
 return r;}
int sale(const State&s){int x=0;for(int e=2;e<6;e++)if(s.eq>>e&1)x+=sell[e];return x;}
unsigned mix(unsigned x){x^=x>>16;x*=0x7feb352d;x^=x>>15;x*=0x846ca68b;return x^(x>>16);}
float value(const State&s,int dep){
 float xp=float(s.xp)/(2*lv[s.level].need);
 float wl=exw*(dep<10?1.3f:1.0f);
 float res=s.hp+20*s.p[0]+50*s.p[1]+100*s.p[2]+(s.money+sale(s))*(50.f/45);
 float gear=0;for(int k=3;k<=7;k++)if(s.bought>>k&1)gear+=((k<6?cost[k]-sell[k]:cost[k])*1.10f)*(dep<23?.96f:.80f);
 // Reward experience and unspent level candies separately; scarce earlier XP changes damage breakpoints.
 float stashed=(200*s.xs+1000*s.large)/float(lv[s.level].need);
 float estimate=0;
 if(credit||shopBias){auto top=topo(s.mask);U m=~s.mask;for(int i=0;i<4;i++,m>>=8)estimate+=leftover[i][m&255];
 estimate=credit*(estimate-itemCredit[top.items])+shopBias*(top.shop?1.f:0.f)*(32-dep)/32.f;}
 return res+wl*(s.level+xp+stashed*.82f)+rarevalue*s.rare+gear+estimate;
}
struct Candidate{State s;Step st;float rank;};
struct K{U m;unsigned sk,other;int xp,money;unsigned pot;bool operator==(const K&b)const{return m==b.m&&sk==b.sk&&other==b.other&&xp==b.xp&&money==b.money&&pot==b.pot;}};
struct KH{size_t operator()(const K&k)const{return (ull(mix(k.m^k.sk^k.money*2654435761u))<<32)|mix(k.other^(k.xp*43u)^(k.pot*97u));}};
void writebest(const State&s,const vector<Step>&fin,int score){
 if(score<=best)return;best=score;vector<Step> v=fin;vector<Step>w;int i=s.par;while(i>=0){w.push_back(history[i].st);i=history[i].par;}reverse(w.begin(),w.end());w.insert(w.end(),v.begin(),v.end());
 ofstream f(output);f<<score<<' '<<profile<<' '<<mode<<' '<<delay<<'\n';for(auto z:w)f<<(int)z.f<<' '<<(int)z.e<<' '<<(int)z.i<<' '<<(int)z.j<<' '<<(int)z.r<<' '<<(int)z.buy<<' '<<(int)z.sells<<' '<<(int)z.pre<<' '<<z.d<<' '<<(int)z.heal.bl<<' '<<(int)z.heal.bs<<' '<<(int)z.heal.l<<' '<<(int)z.heal.s<<' '<<(int)z.heal.m<<' '<<(int)z.xs<<' '<<(int)z.large<<' '<<(int)z.order<<'\n';
 f<<"ranks";for(int k:orderRanks)f<<' '<<k;f<<'\n';cerr<<"new "<<score<<" wild="<<__builtin_popcount(s.mask)<<" lv="<<(int)s.level<<"\n";}
void finish(const State&orig,State s,int fm,vector<Step>&path,bool shopping){
 for(const auto&pr:prepares(s)){const State&r=pr.s;
 for(int b:buys(r,shopping)){State a=r;Step base=pr.st;if(!buy(a,b,base))continue;
 for(int f:{33,34,32}){if(f==32?fm!=3:fm&(1<<(f-33)))continue;
 for(int e=0;e<6;e++){if(!(a.eq>>e&1))continue;
 auto z=hit(a.level,f,e,a.skills);if(z.d>=lv[a.level].h)continue;
 State t=a;Step st=base;st.f=f;st.e=e;st.i=z.i;st.j=z.j;st.d=z.d;
 if(f==32){for(int k=2;k<6;k++)if(k!=e&&(t.eq>>k&1)){st.pre|=1<<k;t.money+=sell[k];t.eq^=1<<k;}}
 if(!heal(t,z.d,shopping,st.heal))continue;
 path.push_back(st);
 if(f==32){int score=t.hp+20*t.p[0]+50*t.p[1]+100*t.p[2]+(shopping?pot[t.money]:0);writebest(orig,path,score);}
 else{expgain(t,en[f].e*(e==1?3:2));finish(orig,t,fm|(1<<(f-33)),path,shopping);}
 path.pop_back();
 }} }}}
int main(int argc,char**argv){
 if(argc<9){cerr<<"search data-directory output width gear-mode skill-profile seed xp-weight candy-weight [noise]\n";return 2;}
 dir=argv[1];output=argv[2];B=atoi(argv[3]);mode=atoi(argv[4]);profile=atoi(argv[5]);seed=atoi(argv[6]);exw=atof(argv[7]);rarevalue=atof(argv[8]);noisev=argc>9?atof(argv[9]):8;delay=argc>10?atoi(argv[10]):0;
 if(argc>16){if(argc!=17||string(argv[16])!="--dsh-357")throw runtime_error("only --dsh-357 is supported after shopBias");dshShopping=true;}
 int ranks[]={0,6,3,5,4,8,7,9,10,11};copy(ranks,ranks+10,orderRanks);
 if(profile&1)swap(orderRanks[1],orderRanks[3]);if(profile&2)swap(orderRanks[1],orderRanks[4]);
 if(profile&4)swap(orderRanks[2],orderRanks[4]);if(profile&8)swap(orderRanks[3],orderRanks[6]);
 if(profile&16)swap(orderRanks[3],orderRanks[7]);if(profile&32)swap(orderRanks[1],orderRanks[6]);
 ifstream inp(dir+"/tower.txt");inp>>N>>I>>L;if(N!=35||I!=13||L!=30)throw runtime_error("tower shape");
 for(int j=0;j<N;j++)inp>>en[j].x>>en[j].y>>en[j].m>>en[j].e;
 for(int j=0;j<I;j++)inp>>it[j].x>>it[j].y>>it[j].t;
 for(int j=1;j<=L;j++)inp>>lv[j].h>>lv[j].need>>lv[j].skill;
 for(auto &g:grid)for(int&v:g)inp>>v;
 ifstream bin(dir+"/damage.bin",ios::binary);bin.read((char*)D,sizeof D);if(!bin)throw runtime_error("damage table");
 for(int k=0;k<169;k++){int x=k%13,y=k/13;for(int n:{x? k-1:-1,x<12?k+1:-1,y?k-13:-1,y<12?k+13:-1})if(n>=0)nbs[k][nbc[k]++]=n;}
 for(int m=0;m<2100;m++){pot[m]=m?pot[m-1]:0;if(m>=20)pot[m]=max(pot[m],20+pot[m-20]);if(m>=45)pot[m]=max(pot[m],50+pot[m-45]);}
 vector<State> q(1);long long generated=0;
 vector<U> guide(33);int radius=32;float repel=0;
 if(argc>11&&string(argv[11])!="-"){ifstream g(argv[11]);if(!g)throw runtime_error("missing guide");int d=0;
 for(int f:wildGuide(g)){guide[d+1]=guide[d]|(1u<<f);d++;}
 for(int j=d+1;j<=32;j++)guide[j]=guide[d];radius=argc>12?atoi(argv[12]):4;repel=argc>13?atof(argv[13]):3;}
 credit=argc>14?atof(argv[14]):0;shopBias=argc>15?atof(argv[15]):0;
 for(int b=0;b<4;b++)for(int m=1;m<256;m++){int k=__builtin_ctz(m),f=b*8+k;
 unsigned sk=(1u<<10)-1;if(idgear()!=7&&mode%8!=5)sk&=~(1u<<9);if(mode%8!=2&&mode%8!=3&&mode%8!=7)sk&=~(1u<<8);
 int damage=hit(23,f,0,sk).d;
 float raw=max(0.f,2.1f*en[f].m+0.012f*en[f].e-damage);
 leftover[b][m]=leftover[b][m&(m-1)]+raw;}
 for(int m=1;m<(1<<13);m++){int t=it[__builtin_ctz(m)].t;itemCredit[m]=itemCredit[m&(m-1)]+(t==0?20:t==1?50:t==2?100:t==3?rarevalue*.50f:0.f);}
 for(int dep=0;dep<=32&&!q.empty();dep++){
 vector<Candidate> cs; unordered_map<K,int,KH> dup;
 int ftests=0;
 for(const State&s:q){Top top=topo(s.mask);
 if(top.exit&&top.shop&&dep>=14&&(ftests++<max(30,min(B/6,220))||dep>=31)){State t=s;t.rare++;vector<Step>p;finish(s,t,0,p,true);}
 if(dep==32)continue;
 for(const auto&pr:prepares(s)){const State&r=pr.s;
 for(int b:buys(r,top.shop)){State a=r;Step base=pr.st;if(!buy(a,b,base))continue;
 for(U fr=top.front;fr;fr&=fr-1){unsigned f=__builtin_ctz(fr);U m=s.mask|(1u<<f);
 if(__builtin_popcount(m&~guide[dep+1])>radius)continue;Top next=topo(m);int items=next.items&~top.items;
 Best hits[6];for(int e=0;e<6;e++)if(a.eq&(1<<e))hits[e]=hit(a.level,f,e,a.skills);else hits[e]={32000,0,0};
 for(int e=0;e<6;e++){
 auto z=hits[e];if(z.d>=lv[a.level].h)continue;
 if(e>=2&&(z.d>=hits[0].d||z.d>=hits[1].d))continue;
 if(e>=3){bool skip=false;for(int k=2;k<e;k++)if(hits[k].d<=z.d)skip=true;if(skip)continue;}
 State t=a;Step st=base;st.f=f;st.e=e;st.i=z.i;st.j=z.j;st.d=z.d;
 if(!heal(t,z.d,top.shop,st.heal))continue;
 t.money+=en[f].m*(e==0?2:1);expgain(t,en[f].e*(e==1?3:2));pick(t,items);t.mask=m;
 float score=value(t,dep+1);
 K k{m,unsigned(t.skills),unsigned(t.bought|(t.eq<<8)|(t.level<<14)|(t.rare<<19)|(t.xs<<22)|(t.large<<24)),int(t.xp/(dep<12?12:32)),
   dshShopping?t.money:0,dshShopping?unsigned(t.p[0]|(t.p[1]<<8)|(t.p[2]<<16)):0u};
 auto p=dup.find(k);if(p!=dup.end()&&cs[p->second].rank>=score)continue;
 Candidate v{t,st,score};if(p!=dup.end())cs[p->second]=v;else{dup.emplace(k,cs.size());cs.push_back(v);}
 generated++;
 }}}}}
 for(auto &v:cs){auto&s=v.s;unsigned x=mix(s.mask+mix(s.xp+137*s.bought+317*s.rare+seed*353u));v.rank+=noisev*((x>>8)/16777216.f)-repel*__builtin_popcount(s.mask&~guide[dep+1]);}
 sort(cs.begin(),cs.end(),[](auto&a,auto&b){return a.rank>b.rank;});
 unsigned cap=max(3,(int)sqrt(B)/2);unordered_map<ull,unsigned> diversity;
 q.clear();for(auto &v:cs){auto &s=v.s;ull key=(ull(s.mask)<<16)|(s.bought<<5)|s.rare;if(diversity[key]++>=cap)continue;
 history.push_back({s.par,v.st});s.par=history.size()-1;q.push_back(s);if(q.size()>=(size_t)B)break;}
 cerr<<"depth "<<dep<<" kept "<<q.size()<<" best "<<best<<"\n";
 }
 cerr<<"generated "<<generated<<"\n";
}
