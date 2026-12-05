// Exact HP/footwork DP for a fixed sequence of interactions, including both shop locations.
#define main priority_search_main
#include "search.cpp"
#undef main
constexpr int MN=6000;
struct Lab{int p,s,f,h,idx;};
struct Link{int prev;vector<int> edge;int target,dir,kind;array<int,12> snap;};
using Links=vector<vector<Link>>;
struct Exact{int score,at,minHP;bool complete;};
#ifdef QIYUE_EXACT_PREFIX_CACHE
struct PrefixEntry{u64 key=0;State s;vector<Lab> labels;int last=0,low=0;};
static vector<PrefixEntry> prefixCache;
static int qGoldAllowance=0,qHpFloor=0;
#endif
Order readSteps(const string&file){
 ifstream f(file);string l;Order o;getline(f,l);getline(f,l);
 while(getline(f,l)){if(l.empty())continue;istringstream row(l);int i;row>>i;o.push_back(i);}return o;
}
int goalPrice(int t,int id){return t<=9?(stage[id]?6:3):t<=11?20:1;}
Exact solve(const Order&o,const string&out="",int virtualHp=0){
 State s;int last=0,lastmin=0,limitHp=0;vector<Lab> labs={{217,0,0,500+virtualHp,0}};Links links;
#ifdef QIYUE_EXACT_PREFIX_CACHE
 s.gold+=qGoldAllowance;limitHp=qHpFloor;
#endif
 int hp[MN],prev[MN],from[MN],edge[MN]; int nxH[MN],nxStand[MN],nxKind[MN],nxDir[MN],nxTarget[MN];
 int ids=0,beginAt=0;
#ifdef QIYUE_EXACT_PREFIX_CACHE
 bool fast=out.empty()&&virtualHp==0;vector<u64> tags;
 if(fast){if(prefixCache.empty())prefixCache.resize(12289);tags.resize(o.size()+1);tags[0]=130242+mixer(qGoldAllowance*2048-qHpFloor);
  for(int j=0;j<(int)o.size();j++)tags[j+1]=mixer(tags[j]^(1000+o[j]));
  for(int j=int(o.size())/5*5;j>0;j-=5){auto&c=prefixCache[tags[j]%prefixCache.size()];if(c.key!=tags[j])continue;
   beginAt=ids=j;s=c.s;labs=c.labels;last=c.last;lastmin=c.low;break;}
 }
#endif
 for(int aj=beginAt;aj<(int)o.size();aj++){int id=o[aj],repeat=1;
#ifdef QIYUE_EXACT_PREFIX_CACHE
  if(fast&&gtype[id]==38)while(aj+repeat<(int)o.size()&&gtype[o[aj+repeat]]==38)repeat++;
#endif
  int t=gtype[id],p=gc[id],price=0,key=t>=35?t-35:-1;
  if((t>=35&&s.gold<(price=sale[key]*repeat))||(t>=8&&t<=12&&s.gold<(price=goalPrice(t,id)))||(t>=4&&t<=6&&s.k[t-4]==0)
   ||(t<35&&(s.m[p]!=t||(stage[id]&&!s.done[p])))||(t>=22&&fight(t,s)>=INF))return {-200000-last,ids,lastmin,false};
  int maxS=0,maxF=0;for(auto &a:labs){maxS=max(maxS,a.s);maxF=max(maxF,a.f);}
  int size=N*(maxS+1)*(maxF+1),sznext=N*(maxS+1+(t==12))*(maxF+1+(t==19));assert(size<=MN&&sznext<=MN);
  auto index=[&](int q,int sh,int fl){return q+N*(sh+(maxS+1)*fl);};
  auto nextidx=[&](int q,int sh,int fl){return q+N*(sh+(maxS+1+(t==12))*fl);};
  fill(hp,hp+size,-INF);fill(nxH,nxH+sznext,-INF);
  using Q=pair<int,int>;priority_queue<Q> q;
  for(auto &a:labs){int i=index(a.p,a.s,a.f);if(a.h<=hp[i])continue;hp[i]=a.h;prev[i]=-1;from[i]=a.idx;q.emplace(a.h,i);}
  const int* z=zone[s.ev/5];
  while(!q.empty()){
   auto [h,i]=q.top();q.pop();if(h!=hp[i])continue;
   int u=i%N,sh=i/N%(maxS+1),fl=i/N/(maxS+1);
   auto relax=[&](int j,int v,int act){if(v<=hp[j]||v<=limitHp)return;hp[j]=v;prev[j]=i;edge[j]=act;from[j]=from[i];q.emplace(v,j);};
   for(int d=0;d<4;d++){int n=adj[u][d];if(n<0)continue;if((!s.m[n]||s.m[n]==2)&&direct(u,n,d))relax(index(n,sh,fl),h-z[n],d);
    n=jp[u][d];if(sh&&n>=0&&!s.m[n])relax(index(n,sh-1,fl),h,4+d);}
   if(fl&&!s.m[224-u]&&u!=112)relax(index(224-u,sh,fl-1),h,8);
  }
  auto interact=[&](int target){for(int d=0;d<4;d++){
   int u=adj[target][d^1];if(u<0||!direct(u,target,d))continue;
   bool item=t>=13&&t<=21;
   for(int sh=0;sh<=maxS;sh++)for(int fl=0;fl<=maxF;fl++){
    int i=index(u,sh,fl);if(hp[i]<=limitHp)continue;
    int h=hp[i];s.hp=h;
    if(t>=22&&t<=34)h-=fight(t,s);
    else if(t>=13&&t<=16)h+=pot[t];else if(t==21)h*=2;else if(key==3)h+=200*repeat;
    if(h<=limitHp&&id!=BOSS)continue;
    auto offer=[&](int pos,int v,int kind){int j=nextidx(pos,sh+(t==12),fl+(t==19));if(v>nxH[j]&&(v>limitHp||id==BOSS)){nxH[j]=v;nxStand[j]=i;nxDir[j]=d;nxKind[j]=kind;nxTarget[j]=target;}};
    offer(u,h,item?1:3);if(item)offer(target,h-z[target],2);
   }
  }};
  if(key>=0){interact(216);interact(6);}else interact(p);
  s.gold-=price;s.done[id]=1;
  if(key>=0){if(key<3){s.k[key]++;s.ev++;}}
  else{
   if(t>=4&&t<=6)s.k[t-4]--;
   if(t==8)s.atk++;if(t==9)s.def++;if(t==10)s.atk+=5;if(t==11)s.def+=5;
   if(t==17)s.gold+=10;if(t==18)s.k[1]++;if(t==20)s.coin=1;
   if(t>=22)s.gold+=mnReward[t]*(1+s.coin);
   if(t>=30&&t<=33){s.m[t==30?88:t==31?219:t==32?23:166]=0;s.ev++;}
   if(t<8||t>9||stage[id])s.m[p]=0;s.ev++;
  }
  vector<Lab> next;vector<Link> row;int nh=-INF;
  for(int j=0;j<sznext;j++){int h=nxH[j];if(h<=-INF)continue;int pos=j%N,idx=j/N,sh=idx%(maxS+1+(t==12)),fl=idx/(maxS+1+(t==12));
   // No benefit to retaining a more expensive label with fewer tools at the same position.
   bool dominated=false;for(int b=fl;b<=maxF+(t==19)&&!dominated;b++)for(int a=sh;a<=maxS+(t==12);a++)
    if((a>sh||b>fl)&&nxH[nextidx(pos,a,b)]>=h){dominated=true;break;}
   if(dominated)continue;
   nh=max(nh,h);int k=next.size();next.push_back({pos,sh,fl,h,k});
   if(!out.empty()){int i=nxStand[j];Link l{from[i],{},nxTarget[j],nxDir[j],nxKind[j],{0,pos,h,s.atk,s.def,s.gold,s.k[0],s.k[1],s.k[2],sh,fl,s.ev}};
    for(;prev[i]>=0;i=prev[i])l.edge.push_back(edge[i]);reverse(l.edge.begin(),l.edge.end());row.push_back(move(l));}
  }
  if(next.empty())return {-100000-(int)o.size()+ids,ids,lastmin,false};
  labs=move(next);if(!out.empty())links.push_back(move(row));last=nh;ids+=repeat;aj+=repeat-1;if(id!=BOSS)lastmin=ids==1?nh:min(lastmin,nh);
#ifdef QIYUE_EXACT_PREFIX_CACHE
  if(fast&&ids%5==0){auto&c=prefixCache[tags[ids]%prefixCache.size()];c.key=tags[ids];c.s=s;c.labels=labs;c.last=last;c.low=lastmin;}
#endif
 }
 if(!out.empty()){
  int k=max_element(labs.begin(),labs.end(),[](const Lab&a,const Lab&b){return a.h<b.h;})->idx;vector<const Link*>seq;
  for(int i=ids-1;i>=0;i--){auto &l=links[i][k];seq.push_back(&l);k=l.prev;}reverse(seq.begin(),seq.end());
  vector<string>keys;vector<array<int,12>> marks;int minActual=500;
  for(int j=0;j<ids;j++){auto l=seq[j];int id=o[j];
   for(int e:l->edge)keys.emplace_back(e==8?"useCenter":e<4?dr[e]:string("hop")+cap[e-4]);
   keys.emplace_back(l->kind==1?string("take")+cap[l->dir]:string(dr[l->dir]));
   if(gtype[id]>=35){keys.push_back("choose"+to_string(gtype[id]-34));keys.push_back("choose5");}
   auto snap=l->snap;snap[0]=keys.size();minActual=min(minActual,snap[2]);marks.push_back(snap);
  }
  ofstream f(out+".txt");f<<last<<" 1 "<<last<<' '<<minActual<<' '<<s.atk<<' '<<s.def<<" 0 0 "<<s.gold<<"\n";
  for(auto &e:keys)f<<e<<' ';f<<"\n";
  for(int j=0;j<ids;j++){f<<o[j];for(int x:marks[j])f<<' '<<x;f<<"\n";}
  ofstream a(out+".ord");for(int id:o)a<<id<<' ';a<<'\n';
 }
 return {last,ids,lastmin,true};
}
#ifndef QIYUE_EXACT_LIBRARY
int main(int argc,char**argv){if(argc<3)return 2;init();loadbase();Order o=readSteps(argv[1]);auto r=solve(o,argv[2]);cerr<<r.score<<" reached "<<r.at<<"/"<<o.size()<<"\n";return r.complete?0:1;}
#endif
