// Work backwards from a known chapter exit. A label records minimum HP and
// minimum tools a predecessor needs. Re-score reconstructed orders independently
// from the title state; reverse labels themselves never establish a clearance.
#define QIYUE_MIDSET_LIBRARY
#include "midset.cpp"
struct RevNav{
 int cost[N],dmg[N],sh[N],fl[N];
 void run(const State&s,int fee,int flyPrice,int maxSh,int maxFl){
  fill(cost,cost+N,INF);cost[s.pos]=dmg[s.pos]=sh[s.pos]=fl[s.pos]=0;
  using P=pair<int,int>;priority_queue<P,vector<P>,greater<P>>q;q.emplace(0,s.pos);
  while(!q.empty()){auto [dist,u]=q.top();q.pop();if(dist!=cost[u])continue;
   auto relax=[&](int p,int ld,int a,int b,int price){if(p<0||(s.m[p]!=0&&s.m[p]!=2))return;int v=dist+price;
    if(v>=cost[p])return;cost[p]=v;dmg[p]=dmg[u]+ld;sh[p]=sh[u]+a;fl[p]=fl[u]+b;q.emplace(v,p);};
   for(int d=0;d<4;d++){int p=adj[u][d];if(p>=0&&direct(p,u,d^1)){int ld=zone[s.ev/5][u];relax(p,ld,0,0,3*ld+1);}
    if(sh[u]<maxSh&&!s.m[u])relax(jp[u][d],0,1,0,fee);}
   if(fl[u]<maxFl&&!s.m[u])relax(224-u,0,0,1,flyPrice);
  }
 }
};
struct RS{State s;u64 mask=0;int link=-1,id=-1;double norm=0,rank=0;};
struct RVStep{int parent,id;};
int main(int ac,char**av){if(ac<8)return 2;init();loadbase();string seedPath=av[1],output=av[7];auto all=readSteps(seedPath);
 int left=stoi(av[2]),right=stoi(av[3]),serial=stoi(av[4]),width=stoi(av[5]),rounds=stoi(av[6]);rng.seed(serial);
 if(right-left>63||left<0||right>(int)all.size()||right<=left)return 3;
 auto pre=startAt(seedPath,left),end=startAt(seedPath,right);int n=right-left;Order part(all.begin()+left,all.begin()+right);
 ifstream inp(seedPath);string line;getline(inp,line);getline(inp,line);vector<double> delta;double prev=700;bool water=false;
 while(getline(inp,line)){istringstream row(line);int id,k,pos,h,a,d,g;if(!(row>>id>>k>>pos>>h>>a>>d>>g))continue;
  water|=id==SP;double w=(water?h*.5:h)+40*g;delta.push_back(w-prev);prev=w;}
 int best=-INF;unordered_map<u64,int>scores;int completed=0;
 auto validate=[&](Order candidate){u64 kh=1547;for(int i:candidate)kh=mixer(kh^(i+1456));if(scores.count(kh))return;
  scores[kh]=1;auto score=[&](const Order&test){auto r=solve(test);if(r.complete&&r.score>best){auto ck=solve(test,output);if(r.score!=ck.score)throw runtime_error("reverse order traceback");best=r.score;cerr<<"checked "<<scores.size()<<" HP "<<best<<"\n";}};score(candidate);
  Order raw;int money=0,debt=0;if(expand(shopPlan(candidate),raw,money,debt)&&raw!=candidate)score(raw);};
 validate(all);
 for(int iter=0;iter<rounds;iter++){
  int shFee=120+ri(260),flyFee=shFee*(2+ri(3)),wTool=35+ri(100),wOrd=ri(45),vLow=ri(15),noise=ri(80);
  vector<RS>beam(1),nx;auto &root=beam[0].s;root=end.s;root.hp+=iter%4==0?0:300+ri(1100);root.shoe=iter%3==0?end.s.shoe:0;root.fly=iter%4==0?end.s.fly:0;
  vector<RVStep>links;
  for(int step=0;step<n&&!beam.empty();step++){nx.clear();unordered_map<u64,int>m;
   for(auto&q:beam){auto&s=q.s;int freeSh=pre.s.shoe-s.shoe,freeFl=pre.s.fly-s.fly;
    for(int j=0;j<n;j++)if(!(q.mask>>j&1)){freeSh+=gtype[part[j]]==12;freeFl+=gtype[part[j]]==19;}
    RevNav nav;nav.run(s,shFee,flyFee,min(freeSh,3),freeFl>0);
    for(int j=0;j<n;j++){if(q.mask>>j&1)continue;int id=part[j],t=gtype[id],p=gc[id];if(t==34||t==21)continue;
     State old=s;
     if(t<35){
      if((t==8||t==9)&&!stage[id]&&old.done[id+225])continue;
      if(t==8)old.atk--;if(t==9)old.def--;if(t==10)old.atk-=5;if(t==11)old.def-=5;
      if(t==20)old.coin=0;if(t==17)old.gold-=10;
      if(t>=8&&t<=12)old.gold+=goalPrice(t,id);if(t>=4&&t<=6)old.k[t-4]++;if(t==18&&--old.k[1]<0)continue;
      if(t>=22){old.gold-=mnReward[t]*(1+old.coin);if(t>=30&&t<=33){old.m[t==30?88:t==31?219:t==32?23:166]=7;old.ev--;}}
      old.m[p]=t;old.ev--;old.done[id]=false;
     }else{int z=t-35;old.gold+=sale[z];if(z<3){if(--old.k[z]<0)continue;old.ev--;}}
     if(old.gold<0||old.ev<0)continue;u64 mask=q.mask|1ull<<j;
     auto offer=[&](int pos,int dest,int extra){if(pos<0||old.m[pos]!=0&&old.m[pos]!=2||nav.cost[dest]>=INF)return;
      RS v;v.s=old;auto&w=v.s;w.pos=pos;w.shoe=max(0,s.shoe+nav.sh[dest]-(t==12));w.fly=max(0,s.fly+nav.fl[dest]-(t==19));int h=s.hp+nav.dmg[dest]+extra;
      if(t>=13&&t<=16)h=max(1,h-pot[t]);if(t==38)h=max(1,h-200);if(t>=22){w.hp=0;int base=fight(t,w);if(base>=INF)return;
       if(t==26){int target=h+base;h=(target-1)*10/7+1;while(h-(int)floor(h*.3)<target)h++;while(h>1&&h-1-(int)floor((h-1)*.3)>=target)h--;}
       else h+=base;}
      w.hp=h;v.mask=mask;v.id=id;v.link=q.link;v.norm=q.norm+delta[left+j];
      int late=0;for(int k=max(0,n-step-1);k<n;k++)late+=!(mask>>k&1);
      v.rank=-h-40*w.gold-v.norm-wTool*w.shoe-(wTool*2+20)*w.fly-wOrd*late
       -max(0,8-step)*.20*manh(w.pos,end.s.pos)-vLow*manh(w.pos,pre.s.pos)*step/n+int(mixer(mask+w.pos+serial)%(noise+1));
      if(step==n-1)v.rank-=manh(w.pos,pre.s.pos)*28+max(0,w.shoe-pre.s.shoe)*700+max(0,w.fly-pre.s.fly)*1200;
      u64 k=mixer(mask)^mixer(w.pos+256ull*(w.shoe+16*(w.fly+2*(w.gold+512))));auto[it,add]=m.emplace(k,nx.size());
      if(add)nx.push_back(move(v));else if(h<nx[it->second].s.hp)nx[it->second]=move(v);
     };
     auto interact=[&](int target){for(int d=0;d<4;d++){int pos=adj[target][d^1];if(pos<0||!direct(pos,target,d))continue;offer(pos,pos,0);
       if(t>=13&&t<=20)offer(pos,target,zone[old.ev/5][target]);}};
     if(t>=35){interact(6);interact(216);}else interact(p);
    }
   }
   if(nx.empty())break;vector<int>ord(nx.size());iota(ord.begin(),ord.end(),0);int cap=min((int)ord.size(),width*4);
   partial_sort(ord.begin(),ord.begin()+cap,ord.end(),[&](int a,int b){return nx[a].rank>nx[b].rank;});beam.clear();unordered_map<u64,int>counts;
   auto take=[&](int j){auto&v=nx[j];links.push_back({v.link,v.id});v.link=links.size()-1;beam.push_back(move(v));};
   for(int i=0;i<cap&&(int)beam.size()<width;i++){int z=ord[i];if(counts[nx[z].mask]++>=max(5,width/70))continue;take(z);ord[i]=-1;}
   for(int i=0;i<cap&&(int)beam.size()<width;i++)if(ord[i]>=0)take(ord[i]);
   if(step==n-1){completed+=beam.size();for(auto&q:beam){Order c(all.begin(),all.begin()+left);for(int k=q.link;k>=0;k=links[k].parent)c.push_back(links[k].id);
     c.insert(c.end(),all.begin()+right,all.end());validate(move(c));}}
  }
  if(iter%4==3)cerr<<"reverse "<<iter+1<<" labels "<<completed<<" unique itineraries "<<scores.size()<<" best "<<best<<"\n";
 }
}
