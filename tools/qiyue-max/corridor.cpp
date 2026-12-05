// Build alternate tours by planning through optional doors, pickups and battles.
// Only the first interaction of a projected corridor is executed, using the real
// resource state. Once a corridor is open, the search replans from the new tile.
#define QIYUE_ROLL_LIBRARY
#include "roll.cpp"
struct Corridor{
 int cost[N],first[N],penalty[N],id[N];
 void run(const State&s,const Nav&n,int keyCost,int income){
  using P=pair<int,int>;priority_queue<P,vector<P>,greater<P>> q;
  for(int p=0;p<N;p++){cost[p]=n.cost[p];first[p]=-1;if(cost[p]<INF)q.emplace(cost[p],p);
   int t=s.m[p];id[p]=p;int v=2;
   if(!t||t==2)v=0;
   else if(t==1||t==3||t==7||t==21||t==34)v=INF;
   else if(t<=6)v=(s.k[t-4]?keyCost:keyCost+20)*sale[t-4];
   else if(t<=12){int price=t<=9?(s.done[p]?6:9):t<=11?20:1;if(t<=9&&s.done[p])id[p]=p+225;v=price<=s.gold?8:INF;}
   else if(t>=22){int dam=fight(t,s);v=dam>=INF||dam>=s.hp?INF:max(5,dam-(s.coin?income:income/3)*mnReward[t])+7;}
   else v=3;penalty[p]=v;
  }
  while(!q.empty()){auto [c,u]=q.top();q.pop();if(c!=cost[u])continue;
   auto next=[&](int p,int add,int picked){int nv=c+add;if(nv>=cost[p])return;cost[p]=nv;first[p]=first[u]>=0?first[u]:picked;q.emplace(nv,p);};
   for(int d=0;d<4;d++){int p=adj[u][d];if(p<0)continue;if(direct(u,p,d)&&penalty[p]<INF)
     next(p,1+3*(zone[n.v][p]+penalty[p]),s.m[p]&&s.m[p]!=2?id[p]:-1);
    p=jp[u][d];if(first[u]>=0&&s.shoe&&p>=0&&!s.m[p])next(p,shoeFee,-1);}
   if(first[u]>=0&&s.fly&&!s.m[224-u])next(224-u,flyFee,-1);
  }
 }
 pair<int,int> approach(int p){int c=INF,f=-2;for(int d=0;d<4;d++){int u=adj[p][d^1];if(u>=0&&direct(u,p,d)&&cost[u]<c){c=cost[u];f=first[u];}}return {c,f};}
};
struct Strand{Order o;int count=0,keycost=32,income=26;bool useStops=true;};
struct SR{int score=-INF,actual=-INF;Order seq;};
SR engine(const Prefix&pre,Strand&gene,Log*l=nullptr){State s=pre.s;bool used[NT]={};for(int id=0;id<546;id++)used[id]=s.done[id];SR ret;
 auto firstKey=[&](int type){int id=450+32*type;while(id<450+32*(type+1)&&used[id])id++;return id;};
 for(int round=0;round<150&&!s.won;round++){
  if(round==gene.count){auto r=simulateFrom(gene.o,s,l);ret.score=r.value;ret.actual=r.value>=900000?r.hp:-INF;return ret;}
  auto&n=navFor(s,shoeFee,flyFee);Corridor soft;soft.run(s,n,gene.keycost,gene.income);int pick=-1;Path dest;
  for(int j=0;j<(int)gene.o.size();j++){int goal=gene.o[j],t=gtype[goal],p=gc[goal];if(used[goal])continue;
   if(goal<450){if(s.m[p]!=t||stage[goal]&&!used[p])continue;
    if(t>=8&&t<=12&&s.gold<(t<=9?(stage[goal]?6:3):t<=11?20:1))continue;
    if(t>=22&&fight(t,s)>=INF)continue;if(t==34&&(!s.water||s.atk+s.def<54))continue;if(t==21&&s.atk+s.def<54)continue;
   }else if(t<38){if(!gene.useStops||s.k[t-35]>=2||s.gold<sale[t-35])continue;}
   else if(t==38&&(s.gold<5||(goal==CASH?s.atk+s.def<54:s.hp>650)))continue;
   if(goal==SP&&s.gold>=5&&!used[CASH])goal=CASH;
   auto route=[&](int id){if(id<450)return soft.approach(gc[id]);auto x=soft.approach(6),y=soft.approach(216);return x.first<y.first?x:y;};
   auto info=route(goal);if(info.first>=INF)continue;int id=info.second<0?goal:info.second;
   for(int resolve=0;resolve<2;resolve++){int type=gtype[id];if(type<4||type>6||s.k[type-4])break;
    if(s.gold<sale[type-4]){id=-1;break;}int key=firstKey(type-4);auto toShop=route(key);if(toShop.first>=INF||toShop.second==id){id=-1;break;}id=toShop.second<0?key:toShop.second;}
   if(id<0||used[id])continue;int which=gtype[id];if(which>=4&&which<=6&&!s.k[which-4])continue;
   int next=goal<450?gc[goal]:-1;if(id==goal){next=-1;for(int k=j+1;k<min(j+10,(int)gene.o.size());k++)if(!used[gene.o[k]]&&gc[gene.o[k]]>=0){next=gc[gene.o[k]];break;}}
   Path a;if(id<450)a=pathTo(s,n,gc[id],next);else{auto x=pathTo(s,n,6,next),y=pathTo(s,n,216,next);a=x.score<y.score?x:y;}
   if(!safe(s,id,n,a))continue;pick=id;dest=a;break;
  }
  if(pick<0)break;used[pick]=true;ret.seq.push_back(pick);use(s,pick,n,dest,l);
 }
 ret.actual=s.won?s.hp:-INF;ret.score=s.won?1000000+s.hp+changeWorth*min(s.gold,4):(s.atk+s.def-20)*5100+s.hp/2+s.ng;return ret;
}
int main(int ac,char**av){if(ac<6)return 2;init();loadbase();int cut=stoi(av[2]),total=stoi(av[3]);rng.seed(stoul(av[4]));string out=av[5];shoeFee=ac>6?stoi(av[6]):230;flyFee=2*shoeFee;slack=0;auto pre=prefixAt(av[1],cut);auto starto=start(av[1]);int best=-INF;vector<pair<int,Strand>> bank;
 auto store=[&](Strand&x,int score){auto l=pre.l;auto ck=engine(pre,x,&l);if(ck.actual!=score||l.actions.back()!=BOSS)throw runtime_error("corridor trace mismatch");ofstream f(out+".txt");int low=500;for(auto&s:l.snapshots)low=min(low,s[2]);f<<score<<" 1 "<<score<<' '<<low<<" 27 27 0 0 "<<l.snapshots.back()[5]<<'\n';for(auto&k:l.keys)f<<k<<' ';f<<'\n';ofstream o(out+".ord");for(int j=0;j<(int)l.actions.size();j++){f<<l.actions[j];o<<l.actions[j]<<' ';for(int t:l.snapshots[j])f<<' '<<t;f<<'\n';}o<<'\n';};
 Strand orig{starto,0};auto r0=engine(pre,orig);bank.emplace_back(r0.score,orig);if(r0.actual>-INF){best=r0.actual;store(orig,best);}
 for(int it=0;it<total;it++){Strand g;bool fresh=it<700||ri(100)<17;if(fresh){g.o=starto;int gran=3+ri(3),offsetX=ri(gran),offsetY=ri(gran);vector<int>bucket(40);iota(bucket.begin(),bucket.end(),0);shuffle(bucket.begin(),bucket.end(),rng);vector<pair<double,int>> list;
   int amount=ri(3)==0?3+ri(12):15+ri(60),span=ri(2)?50:120;bool seen=false;
   for(int j=0;j<(int)g.o.size();j++){int id=g.o[j],p=gc[id];double rank=j;
    if(id==BOSS)seen=true;if(!seen&&p>=0&&!pre.s.done[id])rank+=bucket[(p%15+offsetX)/gran+6*((p/15+offsetY)/gran)]*amount*.12;
    if(id==SP)rank=200;if(id==BOSS)rank=212;if(id==CASH)rank=200;list.emplace_back(rank+ri(5),id);}
   sort(list.begin(),list.end());g.o.clear();for(auto&v:list)g.o.push_back(v.second);g.count=1+ri(80);g.keycost=8+ri(50);g.income=ri(68);g.useStops=ri(2);
  }else{int ix=ri(bank.size());if(ri(100)<65){for(int v=0;v<4;v++){int j=ri(bank.size());if(bank[j].first>bank[ix].first)ix=j;}}g=bank[ix].second;
   int v=ri(100);if(v<72){Order seq;for(int id:g.o)if(id>=546||!pre.s.done[id])seq.push_back(id);if(!seq.empty()){change(g.o,seq);if(ri(5)==0)change(g.o,seq);}}
   if(v>=65){if(ri(2))g.count=clamp(g.count+ri(31)-15,1,110);else {g.keycost=8+ri(50);g.income=ri(68);if(ri(3)==0)g.useStops=!g.useStops;}}
  }
  auto r=engine(pre,g);if(r.actual>best){best=r.actual;store(g,best);cerr<<it<<" hp "<<best<<" corridor decisions "<<g.count<<"\n";}
  if(bank.size()<36)bank.emplace_back(r.score,g);else{int worst=ri(bank.size());for(int j=0;j<5;j++){int k=ri(bank.size());if(bank[k].first<bank[worst].first)worst=k;}if(r.score>bank[worst].first||ri(120)==0)bank[worst]={r.score,move(g)};}
 }
}
