// Stochastic route-order optimiser. Compile with g++ -std=c++17 -O3.
// No transitions in this program are accepted as an actual win without native replay.
#include <bits/stdc++.h>
using namespace std;
constexpr int N=225, NT=598, INF=100000000, SP=8, BOSS=112, COIN=220;
// Map indices of standard special terrain / tiles come from export.mjs.
int raw[N],adj[N][4],jp[N][4],zone[45][N],kdist[N][N],mnReward[35]={},pot[35]={};
int gtype[NT],stage[NT],gc[NT],sale[4]={2,4,6,5};
using Order=vector<int>; using u64=uint64_t;u64 tileHash[N];
u64 mixer(u64 v){v=(v^(v>>30))*0xbf58476d1ce4e5b9ULL;v=(v^(v>>27))*0x94d049bb133111ebULL;return v^(v>>31);}
mt19937 rng; int ri(int n){return rng()%n;}
int manh(int a,int b){return abs(a%15-b%15)+abs(a/15-b/15);}
void init(){
 ifstream f("target/qiyue-max/board.txt");for(int &v:raw)f>>v;if(!f)throw runtime_error("missing board");
 for(int p=0;p<N;p++){int x=p%15,y=p/15;adj[p][0]=y?p-15:-1;adj[p][1]=y<14?p+15:-1;adj[p][2]=x?p-1:-1;adj[p][3]=x<14?p+1:-1;}
 for(int p=0;p<N;p++)for(int d=0;d<4;d++){int q=adj[p][d];jp[p][d]=q<0?-1:adj[q][d];}
 for(int v=0;v<45;v++)for(int p=0;p<N;p++){int r=max(abs(p%15-7),abs(p/15-7));zone[v][p]=r?max(0,(v+2-r)*2):0;}
 int reward[]={7,2,2,5,5,4,2,4,20,10,20,0,0};copy(reward,reward+13,mnReward+22);
 pot[13]=150;pot[14]=300;pot[15]=500;pot[16]=800;
 for(int i=0;i<N;i++)tileHash[i]=mixer(i+12345);
 for(int i=0;i<NT;i++){if(i<450){gc[i]=i%225;gtype[i]=raw[gc[i]];stage[i]=i>=225;}else{gtype[i]=35+min(3,(i-450)/32);gc[i]=-1;stage[i]=0;}}
}
struct State{
 array<unsigned char,N> m{}; array<unsigned char,NT> done{};
 u64 mapHash=0;
 int pos=217,hp=500,atk=10,def=10,gold=5,k[3]={},shoe=0,fly=0,coin=0,ev=0,water=0,won=0,minhp=500;
 int dmgWalk=0,dmgBat=0,treas=0,spent=0,waterAt=0,ng=0,nd=0,beforeMin=500;
 State(){for(int i=0;i<N;i++)m[i]=raw[i];}
 void health(int x){hp+=x;minhp=min(minhp,hp);}
};
int fight(int t,const State&s){int a=s.atk,b=s.def,h=s.hp,dd=max(0,a-b);
 auto rounds=[&](int e,int fld){return (e-1)/(a-fld);};
 switch(t){
 case 22:return rounds(80,0)*max(0,80-b);
 case 23:return rounds(60,3)*20;
 case 24:return rounds(32,0)*max(0,30-b)*3;
 case 25:return (rounds(26,0)+1)*max(0,110-b);
 case 26:return int(floor(max(0,h)*0.3))+rounds(45,8)*max(0,65-b);
 case 27:return 39*max(0,17-b);
 case 28:return rounds(40,5)*max(0,18-b);
 case 29:return dd?((300-1)/dd)*dd:INF;
 case 30:return 499*max(0,20-b);
 case 31:return a>16?rounds(3000,16)*max(0,16-b):INF;
 case 32:return dd?((2000-1)/dd)*dd:INF;
 case 33:return a>10?rounds(10,10)*500:INF;
 case 34:return a>26?rounds(18313,26)*max(0,28-b):INF;
 }return 0;
}
bool direct(int p,int q,int d){return (raw[p]!=2||d==0)&&(raw[q]!=2||d!=1);}
const char* dr[4]={"up","down","left","right"};
const char* cap[4]={"Up","Down","Left","Right"};
struct Nav{
 int cost[N],prev[N],mv[N],loss[N],sh[N],fl[N],v; bool reached[N];
 // cheapest label per position is a search heuristic (not used to prove optimality).
 void run(const State&s,int shoePrice,int flyPrice){
  fill(cost,cost+N,INF);fill(reached,reached+N,false);int p=s.pos;cost[p]=0;loss[p]=sh[p]=fl[p]=0;prev[p]=-1;
  using P=pair<int,int>;priority_queue<P,vector<P>,greater<P>> open;open.emplace(0,p);
  v=s.ev/5;
  while(!open.empty()){
   int z=open.top().first,u=open.top().second;open.pop();if(reached[u]||z!=cost[u])continue;reached[u]=true;
   auto relax=[&](int q,int action,int ld,int shoes,int fly,int more){
    int n=z+more;if(n>=cost[q])return;cost[q]=n;loss[q]=loss[u]+ld;sh[q]=sh[u]+shoes;fl[q]=fl[u]+fly;prev[q]=u;mv[q]=action;open.emplace(n,q);
   };
   for(int d=0;d<4;d++){
    int q=adj[u][d];if(q<0)continue;
    if((s.m[q]==0||s.m[q]==2)&&direct(u,q,d)){int ld=zone[v][q];relax(q,d,ld,0,0,1+ld*3);}
    q=jp[u][d];if(s.shoe>sh[u]&&q>=0&&!s.m[q])relax(q,d+4,0,1,0,shoePrice);
   }
   if(s.fly>fl[u]&&!s.m[N-1-u]&&N-1-u!=u)relax(N-1-u,8,0,0,1,flyPrice);
  }
 }
};
constexpr int CACHE=8192;struct Cached{u64 key=0;Nav n;};static Cached cache[CACHE];
Nav& navFor(const State&s,int shoePrice,int flyPrice){
 u64 val=mixer(s.mapHash ^ mixer(s.pos+256ULL*(s.ev/5+64*(s.shoe+16*(s.fly+2*(shoePrice+1024*flyPrice))))));
 auto &c=cache[val&(CACHE-1)];if(c.key!=val){c.key=val;c.n.run(s,shoePrice,flyPrice);}return c.n;
}
struct Path{int stand=-1,dir=-1,kind=0,score=INF,target=-1,extra=0;}; // kind 1 gentle, 2 enter, 3 interact
Path pathTo(const State&s,const Nav&n,int target,int next=-1){
 Path a;int t=s.m[target];bool item=t>=13&&t<=21;
 for(int d=0;d<4;d++){
  int p=adj[target][d^1];if(p<0||n.cost[p]>=INF||!direct(p,target,d))continue;
  // When a zone is lethal the engine may also refuse to face the tile with gentle pickup.
  int base=n.cost[p],v=n.v,here=next<0?0:manh(p,next),dst=next<0?0:manh(target,next);
  if(!item||base+here*2<a.score){int sc=base+here*2;if(sc<a.score)a={p,d,item?1:3,sc,target,0};}
  if(item){int e=zone[v][target],sc=base+1+e*3+dst*2;
   if(sc<a.score)a={p,d,2,sc,target,e};
  }
 }
 return a;
}
struct Log{vector<string> keys;vector<int> actions; vector<array<int,12>> snapshots;};
void walk(State&s,const Nav&n,const Path&a,Log *log){
 if(log){vector<int> moves;for(int p=a.stand;n.prev[p]>=0;p=n.prev[p])moves.push_back(n.mv[p]);
  for(auto i=moves.rbegin();i!=moves.rend();i++){int m=*i;log->keys.emplace_back(m==8?"useCenter":m<4?string(dr[m]):string("hop")+cap[m-4]);}}
 s.shoe-=n.sh[a.stand];s.fly-=n.fl[a.stand];s.dmgWalk+=n.loss[a.stand];s.health(-n.loss[a.stand]);s.pos=a.stand;
 if(log)log->keys.emplace_back(a.kind==1?string("take")+cap[a.dir]:string(dr[a.dir]));
 if(a.kind==2)s.pos=a.target;
}
void apply(State&s,int id,const Nav&n,const Path&a,Log*l){
 int t=gtype[id],p=a.target;walk(s,n,a,l);s.done[id]=1;
 if(t>=35){int op=t-35;s.gold-=sale[op];s.spent+=sale[op];if(op==3)s.health(200);else{s.k[op]++;s.ev++;}if(l){l->keys.push_back("choose"+to_string(op+1));l->keys.push_back("choose5");}}
 else {
  if(t>=22){int dmg=fight(t,s);s.health(-dmg);s.dmgBat+=dmg;s.gold+=mnReward[t]*(1+s.coin);
   if(t==30||t==31||t==32||t==33){int gate=t==30?88:t==31?219:t==32?23:166;s.m[gate]=0;s.mapHash^=tileHash[gate];s.ev++;}if(t==34)s.won=1;
  }else if(t>=13){if(t<=16)s.health(pot[t]);if(t==17)s.gold+=10;if(t==18)s.k[1]++;if(t==19)s.fly++;if(t==20)s.coin=1;if(t==21){s.waterAt=s.hp;s.health(s.hp);s.water=1;}}
  else if(t>=8){int price=t<=9?(stage[id]?6:3):t<=11?20:1;s.gold-=price;s.spent+=price;
   if(t==8)s.atk++;else if(t==9)s.def++;else if(t==10)s.atk+=5;else if(t==11)s.def+=5;else s.shoe++;
  }else{s.k[t-4]--;s.nd++;}
  if(!(t>=8&&t<=9&&!stage[id])){s.m[p]=0;s.mapHash^=tileHash[p];}
  s.ev++;
 }
 s.health(-a.extra);s.dmgWalk+=a.extra;s.ng++;if(!s.won)s.beforeMin=min(s.beforeMin,s.minhp);
 if(l){l->actions.push_back(id);l->snapshots.push_back({int(l->keys.size()),s.pos,s.hp,s.atk,s.def,s.gold,s.k[0],s.k[1],s.k[2],s.shoe,s.fly,s.ev});}
}
struct Result{int value=-2000000,score=-2000000,pos=0,hp=0,atk=0,def=0,coin=0,left=0,minhp=0,green=0,water=0,win=0,ng=0,spent=0,walk=0,bat=0;};
Result evaluate(const Order&o,Log*l=nullptr,Order*actual=nullptr){
 State s;int shoePrice=320,flyPrice=520; // prices in route effort (three units per HP)
 for(int it=0;it<235;it++){
  const auto&nav=navFor(s,shoePrice,flyPrice);int id=-1;Path a;
  for(int j=0;j<(int)o.size();j++){int u=o[j];if(s.done[u])continue;int t=gtype[u],p=gc[u];
   if(t<35){
    if(!s.m[p]||(stage[u]&&!s.done[p]))continue;
    if(t<7&&!s.k[t-4])continue;
    if(t>=8&&t<=12&&s.gold<(t<=9?(stage[u]?6:3):t<=11?20:1))continue;
    if(t>=22&&fight(t,s)>=INF)continue;
    if(t==34&&(!s.water||s.atk!=27||s.def!=27))continue;
    if(t==21&&(s.atk!=27||s.def!=27))continue;
   }else{
    int k=t-35;if(!s.gold||s.gold<sale[k]||(k<3&&s.k[k]>=3))continue;
   }
   int next=-1;for(int k=j+1;k<min(j+9,(int)o.size());k++)if(!s.done[o[k]]&&gc[o[k]]>=0){next=gc[o[k]];break;}
   if(t>=35){auto x=pathTo(s,nav,6,next),y=pathTo(s,nav,216,next);a=x.score<y.score?x:y;}
   else a=pathTo(s,nav,p,next);
   if(a.stand>=0){
    if(t==21&&s.gold>=5&&!s.water){auto north=pathTo(s,nav,6,8),south=pathTo(s,nav,216,8),shop=north.score<south.score?north:south;
     int cand=546;while(cand<NT&&s.done[cand])cand++;
     if(cand<NT&&shop.stand>=0&&s.gold/5*200>2*nav.loss[shop.stand]+35){id=cand;a=shop;break;}}
    id=u;break;
   }
  }
  if(id<0)break;
  apply(s,id,nav,a,l);if(actual)actual->push_back(id);if(s.won)break;
 }
 Result r;r.pos=s.pos;r.hp=s.hp;r.atk=s.atk;r.def=s.def;r.coin=s.coin;r.green=s.done[126];r.water=s.water;r.win=s.won;r.ng=s.ng;r.minhp=s.minhp;r.spent=s.spent;r.walk=s.dmgWalk;r.bat=s.dmgBat;r.left=s.gold;
 // Infeasible intermediate HP is allowed for optimisation only. Every delivered
 // route has positive HP at every interaction and is replayed by the original engine.
 int neg=min(0,s.minhp-1);
 if(s.won){r.score=s.hp;r.value=1000000+s.hp+min(0,s.beforeMin-1)*2;}
 else {int st=s.atk+s.def-20;
  r.value=st*5200+900*!!s.done[126]+s.hp/2+min(0,neg)*2+s.gold*5+s.ng*2;
 }
 return r;
}
Order base;int seedNum;
void loadbase(){
 for(int p=0;p<N;p++){int t=raw[p];if(t<=3||t==7)continue;base.push_back(p);if(t==8||t==9)base.push_back(p+225);}
 for(int t=0;t<4;t++)for(int j=0;j<(t==0?9:t==1?13:t==2?9:50);j++)base.push_back(450+32*t+j);
}
void initOrder(Order&o,string file){
 vector<int> used(NT);ifstream in(file);int j;while(in>>j){if(j<NT&&!used[j]){o.push_back(j);used[j]=1;}}
 Order rest;for(int j:base)if(!used[j])rest.push_back(j);
 shuffle(rest.begin(),rest.end(),rng);
 stable_sort(rest.begin(),rest.end(),[](int a,int b){auto rank=[](int i){int t=gtype[i];return t==34?7:t==21?6:t==38?5:(t>=35?2:1);};return rank(a)<rank(b);});
 o.insert(o.end(),rest.begin(),rest.end());
}
void mutate(Order&o){
 int n=o.size(),r=ri(100),a=ri(n),b=ri(n);if(a>b)swap(a,b);if(a==b)return;
 if(r<43){int len=1+(ri(100)<24?ri(min(9,b-a+1)):0);if(ri(2))rotate(o.begin()+a,o.begin()+min(a+len,b),o.begin()+b+1);else rotate(o.begin()+a,o.begin()+max(a,b-len+1),o.begin()+b+1);}
 else if(r<72)swap(o[a],o[b]);
 else if(r<86){a=ri(n-1);b=min(n-1,a+1+ri(7));reverse(o.begin()+a,o.begin()+b+1);}
 else {int z=1+ri(3);for(int i=0;i<z;i++)swap(o[ri(n)],o[ri(n)]);}
}
void normalize(Order&o, const Order&used){
 // Place the decisions actually taken in chronological order; this makes nearby
 // swaps correspond to nearby events. Keep all skipped alternatives available.
 bool use[NT]={};for(int i:used)use[i]=true;Order a=used;
 for(int i:o)if(!use[i])a.push_back(i);o=move(a);
}
void targeted(Order&o){
 int n=o.size(),boss=find(o.begin(),o.end(),BOSS)-o.begin(),m=min(n-1,boss);
 int r=ri(100);
 if(r<25&&m+1<n){int i=m+1+ri(n-m-1),j=ri(m+1);rotate(o.begin()+j,o.begin()+i,o.begin()+i+1);}
 else if(r<40&&m>2){int i=ri(m),j=m+ri(n-m);rotate(o.begin()+i,o.begin()+i+1,o.begin()+j+1);}
 else if(r<65&&m>2){int a=ri(m),b=min(m-1,max(0,a+ri(21)-10));swap(o[a],o[b]);}
 else if(r<80&&m>1){int i=ri(m),t=gc[o[i]];if(t<0)return;
  int j=ri(m),dist=999;for(int h=0;h<10;h++){int v=ri(m),p=gc[o[v]];if(v!=i&&p>=0&&manh(p,t)<dist){j=v;dist=manh(p,t);}}
  if(i>j)rotate(o.begin()+j,o.begin()+i,o.begin()+i+1);else if(j>i)rotate(o.begin()+i,o.begin()+i+1,o.begin()+j+1);}
 else mutate(o);
}
void save(const string&name,const Order&o,const Result&r){
 ofstream f(name+".ord");for(int i:o)f<<i<<' ';f<<'\n'; f.close();
 Log log;auto check=evaluate(o,&log);ofstream h(name+".txt");
 h<<check.value<<' '<<check.win<<' '<<check.hp<<' '<<check.minhp<<' '<<check.atk<<' '<<check.def<<' '<<check.walk<<' '<<check.bat<<' '<<check.left<<"\n";
 for(auto &k:log.keys)h<<k<<' ';h<<"\n";for(int i=0;i<(int)log.actions.size();i++){h<<log.actions[i];for(int x:log.snapshots[i])h<<' '<<x;h<<'\n';}
}
int main(int argc,char**argv){
 if(argc<5){cerr<<"search seed/input.ord serial rounds outstem\n";return 2;}
 init();loadbase();rng.seed(stoul(argv[2]));Order best;initOrder(best,argv[1]);string out=argv[4];int lim=stoi(argv[3]);Result br=evaluate(best);Order cur=best;Result cr=br;
 save(out,best,br);int period=argc>5?stoi(argv[5]):8500;double top=argc>6?stod(argv[6]):285;
 auto strip=[&](Order&o){
   Order seq; auto r=evaluate(o,nullptr,&seq);bool u[NT]={};for(int i:seq)u[i]=true;Order rest;
   for(int i:o)if(!u[i])rest.push_back(i);shuffle(rest.begin(),rest.end(),rng);
   if(seq.size()>3){int k=3+ri(12),idx=ri(seq.size()-2);k=min((int)seq.size()-idx-1,k);
     if(ri(2))shuffle(seq.begin()+idx,seq.begin()+idx+k,rng);else{Order tmp(seq.begin()+idx,seq.begin()+idx+k);seq.erase(seq.begin()+idx,seq.begin()+idx+k);seq.insert(seq.begin()+ri(seq.size()),tmp.begin(),tmp.end());}}
   seq.insert(seq.end(),rest.begin(),rest.end());o=move(seq);
 };
 for(int i=1;i<=lim;i++){
  if(i%period==0){cur=best;if(ri(4))strip(cur);cr=evaluate(cur);}
  auto x=cur;int nm=1+(ri(24)==0?ri(5):0);while(nm--)targeted(x);Order actual;actual.reserve(200);auto r=evaluate(x,nullptr,&actual);
  double temp=top*pow(0.015,double(i%period)/period);
  if(r.value>=cr.value||double(ri(1000000))/1e6<exp(double(r.value-cr.value)/temp)){cur=move(x);cr=r;
    if(ri(25)==0){auto fixed=cur;normalize(fixed,actual);auto fr=evaluate(fixed);if(fr.value>=cr.value){cur=move(fixed);cr=fr;}}}
  if(cr.value>br.value){br=cr;best=cur;save(out,best,br);}
  if(i%2000==0)cerr<<i<<" "<<br.value<<" hp "<<br.hp<<" min "<<br.minhp<<" stats "<<br.atk<<"/"<<br.def<<" walk "<<br.walk<<" gold "<<br.left<<"\n";
 }
 cerr<<"final "<<br.value<<" hp "<<br.hp<<" min "<<br.minhp<<"\n";return 0;
}
