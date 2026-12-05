// Search independently for economic openings, then attach full continuations.
#define QIYUE_FLEX_LIBRARY
#include "flex.cpp"
struct Open{State s;double cost=0,rank=0;int tr=-1,id=-1,paid=0;};
struct Edge{int parent,id;};
struct Route{double cost;Order o;int paid=0,sh=0,fl=0,hp=0;};
int main(int ac,char**av){if(ac<6)return 2;init();loadbase();rng.seed(stoul(av[2]));int width=stoi(av[3]);string out=av[4];int mode=stoi(av[5]);
 int fee=ac>6?abs(stoi(av[6])):208;bool keepFly=ac>6&&stoi(av[6])<0;shoeFee=fee;flyFee=2*fee;slack=0;changeWorth=35;Order continuation=start(av[1]);
 vector<Open> beam(1),next;vector<Edge> path;map<int,Route> found;unordered_map<u64,int> dedup;
 int minimum[35]={};State mx;mx.atk=mx.def=27;mx.hp=0;
 for(int t=22;t<=34;t++)minimum[t]=(t==29?285:t==32?1984:fight(t,mx));
 Order goals;for(int id:base)if(id<450&&gtype[id]!=34&&gtype[id]!=21)goals.push_back(id);
 auto finish=[&](const Open&v){Order ord{COIN};for(int k=v.tr;k>=0;k=path[k].parent)ord.push_back(path[k].id);reverse(ord.begin(),ord.end());
  int kd=v.paid*2048+v.s.done[128]+2*v.s.done[126]+4*v.s.done[96]+8*(v.s.atk>=19)+16*(v.s.done[25]||v.s.done[59])+32*v.s.done[94]+64*v.s.done[196]+128*v.s.done[4]+256*v.s.done[31]+512*(v.s.shoe>0)+1024*(v.s.fly>0);
  double c=v.cost-.12*min(v.s.hp,2500)-35*v.s.shoe-45*v.s.fly-18*min(v.s.gold,30);
  auto it=found.find(kd);if(it==found.end()||c<it->second.cost)found[kd]={c,move(ord),v.paid,v.s.shoe,v.s.fly,v.s.hp};
 };
 for(int depth=0;depth<96;depth++){
  next.clear();dedup.clear();
  for(auto &q:beam){auto &s=q.s;State spend=s;if(keepFly)spend.fly=0;auto&nav=navFor(spend,fee,2*fee);
   auto tryit=[&](int id){int t=gtype[id],p=gc[id];if(s.done[id])return;
    if(t<35){if(s.m[p]!=t||(stage[id]&&!s.done[p]))return;if(t<7&&!s.k[t-4])return;
     if(t>=8&&t<=12&&s.gold<(t<=9?(stage[id]?6:3):t<=11?20:1))return;
     if(t>=22&&fight(t,s)>=INF)return;
     if((t==8&&s.atk>=17||t==9&&s.def>=16)&&mode!=2)return;
     if((t==32||t==30)&&mode==0)return;
    if(mode>=13&&mode<=16){
     if(t==9&&!s.done[150]&&s.def>=(mode==15?12:11))return;
     if(t==31&&!s.done[150]||t==32||t==30&&mode!=16)return;
    }
    if(mode>=17&&mode<=23){
     int level=mode==17?12:mode==18||mode==21?14:mode==19?16:11;
     if(id==189&&s.def<level)return;
     if((mode==20||mode==21)&&id==159)return;
     if(mode==22&&t==27&&s.def<14)return;
     if(mode==23&&id==189)return;
    }
    if((mode==4||mode==6)&&p==4)return;
     if((mode==5||mode==6)&&p==121)return;
     if(mode==7&&p==31)return;
     if(mode==8&&p==4&&!s.done[94])return;
     if(mode>=9&&mode<=12){if(p==4||p==31&&mode!=11)return;if(mode==10&&p==121)return;if(p==44&&mode!=12)return;}
    }else if(s.gold<sale[t-35]||(t<38&&s.k[t-35]>=2))return;
    Path a;if(t>=35){auto u=pathTo(s,nav,216),v=pathTo(s,nav,6);a=u.score<v.score?u:v;}else a=pathTo(s,nav,p);
    if(a.stand<0||!safe(s,id,nav,a))return;Open v;v.s=s;v.tr=q.tr;v.id=id;apply(v.s,id,nav,a,nullptr);
    int wd=v.s.dmgWalk-s.dmgWalk,bd=v.s.dmgBat-s.dmgBat;v.paid=q.paid+(t>=22&&t<=34?mnReward[t]:0);
    v.cost=q.cost+wd+bd+(t>=22&&t<=34?mnReward[t]*40-minimum[t]:0)+(t>=35&&t<=37?sale[t-35]*34:0)+(t==12?13:0)+((t>=4&&t<=6)?13:0);
    if(id==COIN){if(mode<9||mode>=13||v.s.done[25]||v.s.done[59])finish(v);return;}
    int pa=min(7,v.s.atk-10),pd=min(6,v.s.def-10),lev=pa+pd;
    // Actual combat and walking losses, plus battle gold forfeited before the coin.
    // Consumable potions are credited only for staying alive. Tie-break on
    // multiple sectors and on proximity to a still-useful stall.
    int dnear=45;for(int k:{31,215,145,4,94,14,171,121,84,196,73,11,98,220}){
     int gt=raw[k];if((gt==8&&pa>=7)||(gt==9&&pd>=6)||!v.s.m[k]||(k==98&&lev<11)||(k==220&&!v.s.done[98]))continue;dnear=min(dnear,manh(v.s.pos,k));}
    double gcap=max(4,60-pa*4-pd*4);double cash=min((double)v.s.gold,gcap);
    v.rank=-v.cost+(mode==1?440:mode==2?300:450)*lev+min(pa,pd)*(mode==0?95:55)+cash*(mode==1?56:41)+min(2000,v.s.hp)*.16-min(550,max(0,550-v.s.hp))*.85
      +v.s.shoe*65+v.s.fly*115+(v.s.done[98]?1150:0)+(mode==2?(v.s.done[128]?400:0)+(v.s.done[96]?370:0):0)-dnear*9;
    v.rank+=int(mixer(v.s.mapHash+v.s.pos+depth+mode*113)%75);
    if(mode>=4){if(mode==4||mode==6||mode==7||mode==8)v.rank+=380*v.s.done[93]+540*v.s.done[94];if(mode==5||mode==6)v.rank+=450*v.s.done[198]+520*v.s.done[196];}
    if(mode>=13&&mode<=16){
     v.rank+=230*v.s.done[101]+(mode==14?1450:900)*v.s.done[128]+(mode==14?1200:850)*v.s.done[150];
     v.rank+=200*v.s.done[165]+190*v.s.done[151]+130*v.s.done[154]+120*v.s.done[199]+100*v.s.done[185]+130*v.s.done[153];
     if(!v.s.done[150])v.rank+=min(v.s.gold,20)*19+min(v.s.hp,1550)*.19;
     if(!v.s.done[128])v.rank+=min(5,v.s.atk-10)*95+180*v.s.done[143];
     if(mode==15)v.rank+=340*v.s.done[94]+280*v.s.done[319];
     if(mode==16)v.rank+=750*v.s.done[96]+780*v.s.done[89]+105*(v.s.def>=18);
    }
    if(mode>=17&&mode<=23){v.rank+=150*v.s.done[101]+150*v.s.done[171]+110*v.s.done[396]+95*v.s.done[200]+100*v.s.done[185];
     if(!v.s.done[189])v.rank+=135+min(4,v.s.def-10)*58;
    }
    if(mode>=9&&mode<=12){v.rank+=250*v.s.done[101]+320*v.s.done[86]+160*v.s.done[71]+180*v.s.done[70]+350*v.s.done[40]+550*v.s.done[25]+340*v.s.done[11]+420*v.s.done[14]+500*v.s.done[59]+(v.s.done[40]?0:280*min(1,v.s.k[2]));
     if(mode==12)v.rank+=510*v.s.done[58]+220*v.s.done[73]+340*v.s.done[44];}
    u64 hash=v.s.mapHash^mixer(v.s.pos+256ull*(v.s.atk+32*(v.s.def+32*(v.s.k[0]+4*(v.s.k[1]+4*(v.s.k[2]+4*(v.s.shoe+14*v.s.fly)))))))^mixer(v.s.gold/3+512*(v.s.ev%5));
    auto [it,ins]=dedup.emplace(hash,next.size());if(ins)next.push_back(move(v));else if(v.rank>next[it->second].rank)next[it->second]=move(v);
   };
   for(int id:goals)tryit(id);
   for(int k=0;k<4;k++){if(k==3&&s.hp>=650)continue;int id=450+32*k,cap=k==3?4:k==0?9:k==1?13:9;int j=0;while(j<cap&&s.done[id+j])j++;if(j<cap)tryit(id+j);}
  }
  if(next.empty())break;vector<int>ord(next.size());iota(ord.begin(),ord.end(),0);auto cmp=[&](int a,int b){return next[a].rank>next[b].rank;};
  sort(ord.begin(),ord.end(),cmp);beam.clear();unordered_map<int,int>cells;unordered_map<u64,int>maps;
  for(int id:ord){auto&v=next[id];int pa=min(7,v.s.atk-10),pd=min(6,v.s.def-10),reg=v.s.pos%15/4+4*(v.s.pos/15/4);
   int bin=reg+16*(min(4,v.s.gold/9)+5*(pa+8*(pd+7*!!v.s.done[98])));
   if(cells[bin]>=max(8,width/110)||maps[v.s.mapHash]>=7)continue;cells[bin]++;maps[v.s.mapHash]++;
   int tr=path.size();path.push_back({v.tr,v.id});v.tr=tr;beam.push_back(move(v));if((int)beam.size()>=width)break;
  }
  if(depth%12==11)cerr<<"depth "<<depth+1<<" width "<<beam.size()<<" coin signatures "<<found.size()<<"\n";
 }
 Rec best;ofstream summ(out+"-openings.txt");int ix=0;
 for(auto &[key,e]:found){
  bool seen[NT]={};Order o;for(int id:e.o)if(!seen[id]){o.push_back(id);seen[id]=true;}for(int id:continuation)if(!seen[id]){o.push_back(id);seen[id]=true;}
  auto r=simulate(o);r.o=o;summ<<e.paid<<" "<<e.cost<<" "<<r.value<<" "<<r.hp<<" "<<e.o.size()<<" "<<e.sh<<" "<<e.fl<<" "<<e.hp<<'\n';
  if(r.value>best.value){best=r;saveFlex(out,best);}
  ofstream f(out+"-"+to_string(ix++)+".ord");for(int id:o)f<<id<<' ';f<<'\n';
 }
 cerr<<"openings "<<found.size()<<" best continuation "<<best.value<<" hp "<<best.hp<<"\n";
}
