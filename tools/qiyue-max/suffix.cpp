// Preserve an independently searched coin opening and optimize from its actual state.
#define QIYUE_FLEX_LIBRARY
#include "flex.cpp"
struct Source{State s;Log l;};
void writeTrace(const string&out,const Log&l,int val){ofstream f(out+".txt");int low=500;for(auto&p:l.snapshots)low=min(low,p[2]);auto&p=l.snapshots.back();
 f<<val<<' '<<(l.actions.back()==BOSS)<<' '<<p[2]<<' '<<low<<' '<<p[3]<<' '<<p[4]<<" 0 0 "<<p[5]<<'\n';for(auto&k:l.keys)f<<k<<' ';f<<'\n';for(int i=0;i<(int)l.actions.size();i++){f<<l.actions[i];for(int t:l.snapshots[i])f<<' '<<t;f<<'\n';}}
Source rebuild(string file,int price){bool keepFly=price<0;price=abs(price);Source v;ifstream f(file);int id;while(f>>id){auto&s=v.s;State spend=s;if(keepFly)spend.fly=0;auto&n=navFor(spend,price,price*2);Path a;if(id>=450){auto x=pathTo(s,n,216),y=pathTo(s,n,6);a=x.score<y.score?x:y;}
  else a=pathTo(s,n,gc[id]);if(a.stand<0)throw runtime_error("unreachable prefix");
  apply(s,id,n,a,&v.l);if(id>=546)s.treas++;if(s.hp<=0)throw runtime_error("dead prefix");if(id==COIN)return v;}throw runtime_error("missing coin");}
int main(int ac,char**av){if(ac<7)return 2;init();loadbase();int seed=stoi(av[4]),steps=stoi(av[5]);rng.seed(seed);auto source=rebuild(av[1],stoi(av[2]));string out=av[6];writeTrace(out+"-coin",source.l,source.s.hp);if(!steps)return 0;
 shoeFee=ac>7?stoi(av[7]):245;flyFee=shoeFee*2;slack=ac>8?stoi(av[8]):-2000;changeWorth=35;minRedAttack=ac>9?stoi(av[9]):0;Order primary=start(av[3]);
 if(ac>10){
  int flags=stoi(av[10]);auto step=[&](int id,int next){auto&s=source.s;if(id<450&&s.done[id])return true;int t=gtype[id];if(id<450&&(s.m[gc[id]]!=t||stage[id]&&!s.done[gc[id]]||t>=8&&t<=12&&s.gold<(t<=9?(stage[id]?6:3):t<=11?20:1)))return false;if(id>=450&&s.gold<sale[t-35])return false;
   auto&n=navFor(s,shoeFee,flyFee);Path p;if(id>=450){auto x=pathTo(s,n,216,next),y=pathTo(s,n,6,next);p=x.score<y.score?x:y;}else p=pathTo(s,n,gc[id],next);
   if(p.stand<0||s.hp<=n.loss[p.stand])return false;auto tmp=s;apply(tmp,id,n,p,nullptr);if(tmp.hp<=0)return false;apply(s,id,n,p,&source.l);return true;};
  if(flags&1)step(221,126);
  if(flags&2){int id=482;while(source.s.done[id])id++;step(id,126);}
  if(flags&4){int id=450;while(source.s.done[id])id++;step(id,126);}
  if(flags&8)step(114,126);
  if(!step(126,94)){step(221,114);step(114,126);step(143,126);step(110,126);if(!step(126,94)){cerr<<"green unreachable at selected start\n";return 4;}}
  if(flags&16)step(319,4);if(flags&32)step(110,4);
  writeTrace(out+"-green",source.l,source.s.hp);
 }
 auto get=[&](Order o){auto r=simulateFrom(o,source.s);r.o=move(o);return r;};
 auto save=[&](const Rec&r){Log l=source.l;auto c=simulateFrom(r.o,source.s,&l);writeTrace(out,l,c.value);ofstream f(out+".ord");for(int id:r.o)f<<id<<' ';f<<'\n';};
 Rec best=get(primary),real=best;vector<Rec> pool;pool.push_back(best);save(best);int record=real.value;
 auto consider=[&](const Rec&x){if(x.value>best.value)best=x;int v=x.value>=900000?1000000+x.hp+4*min(0,x.pre-1):x.value;
  if(v>record){record=v;real=x;save(real);if(v>999000)cerr<<"new "<<real.hp<<" min "<<real.pre<<"\n";}};
 for(auto&e:filesystem::directory_iterator("target/qiyue-max")){string name=e.path().filename().string();if(e.path().extension()==".txt"&&(name.rfind("run",0)==0||name.rfind("bri",0)==0||name.rfind("debt",0)==0)){auto r=get(start(e.path().string()));consider(r);pool.push_back(move(r));}}
 vector<Order> legs={{221,114,126,93,94,319},{159,146,147,162,101},{61,91,75,45,15,31,256,0,1},
  {65,50,49,19,4,229,3,17,20},{51,36,21,52,64,48,47},{128,143,110,141},{199,198,197,213,196,421,211,210,165,151,150},
  {96,86,89,104,87,73,298},{208,193,223,224,179,164,149,134,163,177,132,100,102},
  {70,58,59,44,29,14,239,43,13,12,11,236,26,25,22,38}};
 for(int trial=0;trial<1050;trial++){vector<int> phases={0,1,2,3,4,5,6,7,8,9};shuffle(phases.begin(),phases.end(),rng);if(ri(3))sort(phases.begin(),phases.begin()+3);
  bool used[NT]={};Order o;auto add=[&](int id){if(!used[id]){o.push_back(id);used[id]=true;}};int keys[3]={450,482,514};for(int k=0;k<3;k++)while(source.s.done[keys[k]])keys[k]++;
  for(int sec:phases){if(ri(5)==0){int type=ri(3);if(keys[type]<450+32*type+(type==1?13:9))add(keys[type]++);}
   for(int id:legs[sec])add(id);}
  for(int id:primary)add(id);auto r=get(move(o));consider(r);pool.push_back(move(r));}
 for(int k=0;k<500;k++){Order o=primary;vector<int> regs={0,1,2,3,4,5,6,7,8};shuffle(regs.begin(),regs.end(),rng);int center=ri(100);bool global=ri(2);
  vector<pair<double,int>> ranked;
  for(int j=0;j<(int)o.size();j++){int id=o[j],p=gc[id],t=gtype[id];double sc=j*(global?.4:1.0);
   if(p>=0)sc+=regs[p%15/5+3*(p/15/5)]*(global?13:5);else sc+=int(ri(40))-20;
   if(id==BOSS)sc=170;if(id==SP||id==CASH)sc=155+ri(12);ranked.push_back({sc+ri(12),id});}
  sort(ranked.begin(),ranked.end());o.clear();for(auto&x:ranked)o.push_back(x.second);auto r=get(move(o));consider(r);pool.push_back(move(r));
 }
 sort(pool.begin(),pool.end(),[](auto&a,auto&b){return a.value>b.value;});if(pool.size()>20)pool.resize(20);Rec cur=best;
 for(int it=1;it<=steps;it++){
  int phase=it%7861;if(!phase){cur=ri(3)?best:pool[ri(pool.size())];if(ri(2)){auto o=cur.o;for(int j=0;j<2+ri(10);j++)change(o,cur.seq);auto r=get(move(o));if(r.value>cur.value-5500)cur=move(r);}}
  auto o=cur.o;int n=1+(ri(15)==0?2+ri(5):0);while(n--)change(o,cur.seq);auto x=get(move(o));
  double temp=(145+65*(it/7861%4))*pow(.017,double(phase)/7861);if(x.value>=cur.value||double(ri(100000))/1e5<exp((x.value-cur.value)/temp)){
   cur=move(x);if(ri(24)==0){auto o=cur.o;normalize(o,cur.seq);auto z=get(move(o));if(z.value>=cur.value)cur=move(z);}consider(cur);
   if(ri(400)==0){int k=ri(pool.size());if(cur.value>pool[k].value||ri(6)==0)pool[k]=cur;}
  }
 }cerr<<"suffix best "<<real.value<<" HP "<<real.hp<<" min "<<real.pre<<" opening HP "<<source.s.hp<<" gold "<<source.s.gold<<"\n";
}
