// Compare legal next decisions by playing their entire remaining itinerary.
// Each survivor retains the continuation that actually achieved its rank.
#define QIYUE_FLEX_LIBRARY
#include "flex.cpp"
struct Move{int id;Path p;};
struct Chain{int parent;Move m;};
struct RN{State s;int tr=-1;u64 shape=0;Order order;int val=-INF;};
struct Child{State s;int parent;Move m;u64 shape;Order o;int val,real;};
struct Prefix{State s;Log l;};
Prefix prefixAt(string file,int cut){
 Prefix b;ifstream f(file);string line;getline(f,line);getline(f,line);istringstream in(line);vector<string>keys;string k;while(in>>k)keys.push_back(k);
 static Nav fake{};int n=0,end=0,low=500;while(n++<cut&&getline(f,line)){istringstream row(line);int id;array<int,12> p;if(!(row>>id))break;for(int&v:p)row>>v;
  apply(b.s,id,fake,{b.s.pos,0,3,0,id<450?gc[id]:216,0},nullptr);if(id>=546)b.s.treas++;
  b.s.pos=p[1];b.s.hp=p[2];b.s.atk=p[3];b.s.def=p[4];b.s.gold=p[5];for(int i=0;i<3;i++)b.s.k[i]=p[6+i];b.s.shoe=p[9];b.s.fly=p[10];b.s.ev=p[11];end=p[0];low=min(low,b.s.hp);b.s.minhp=b.s.beforeMin=low;
  b.l.actions.push_back(id);b.l.snapshots.push_back(p);
 }b.l.keys.assign(keys.begin(),keys.begin()+end);return b;
}
#ifndef QIYUE_ROLL_LIBRARY
int main(int ac,char**av){if(ac<6)return 2;init();loadbase();int cut=stoi(av[2]),width=stoi(av[3]);rng.seed(stoul(av[4]));string out=av[5];shoeFee=ac>6?stoi(av[6]):255;flyFee=2*shoeFee;slack=0;changeWorth=22;int spread=ac>7?stoi(av[7]):130;
 auto pref=prefixAt(av[1],cut);auto initial=start(av[1]);vector<RN> beam={{pref.s,-1,0,initial,0}};vector<Chain> trace;
 int best=-INF;vector<Child> cand;unordered_map<u64,int> dedup;int endDepth=ac>8?stoi(av[8]):155;
 auto store=[&](const RN&q,const Move&m,const Order&policy,int expected){
  auto s=pref.s;auto l=pref.l;vector<Move>moves;for(int k=q.tr;k>=0;k=trace[k].parent)moves.push_back(trace[k].m);reverse(moves.begin(),moves.end());moves.push_back(m);
  for(auto &m:moves){auto&n=navFor(s,shoeFee,flyFee);use(s,m.id,n,m.p,&l);}
  if(!s.won){auto r=simulateFrom(policy,s,&l);if(r.hp!=expected)throw runtime_error("rollout replay mismatch");}
  if(l.actions.back()!=BOSS||l.snapshots.back()[2]!=expected)throw runtime_error("not a complete witness");
  int low=500;for(int i=0;i+1<(int)l.snapshots.size();i++)low=min(low,l.snapshots[i][2]);if(low<1)throw runtime_error("prefix dead");
  ofstream f(out+".txt");f<<expected<<" 1 "<<expected<<' '<<min(expected,low)<<" 27 27 0 0 "<<l.snapshots.back()[5]<<'\n';for(auto&k:l.keys)f<<k<<' ';f<<'\n';
  ofstream o(out+".ord");for(int i=0;i<(int)l.actions.size();i++){f<<l.actions[i];for(int z:l.snapshots[i])f<<' '<<z;f<<'\n';o<<l.actions[i]<<' ';}o<<'\n';
 };
 for(int d=0;d<endDepth&&!beam.empty();d++){
  cand.clear();dedup.clear();for(int pi=0;pi<(int)beam.size();pi++){auto&q=beam[pi];auto&s=q.s;auto &n=navFor(s,shoeFee,flyFee);
   for(int id:base){int t=gtype[id],p=gc[id];if(id<546&&s.done[id])continue;
    if(id>=450){
     if(t<=37){int k=t-35,first=450+32*k;while(s.done[first])first++;if(id!=first||s.k[k]>=3||s.gold<sale[k])continue;}
     else {if(id!=546&&id!=CASH)continue;if(s.gold<5||s.treas>=50||id==546&&s.hp>1850||id==CASH&&(s.atk+s.def<54||s.gold<10))continue;}
    }else{
     if(s.m[p]!=t||stage[id]&&!s.done[p]||t<7&&!s.k[t-4])continue;
     if(t>=8&&t<=12&&s.gold<(t<=9?(stage[id]?6:3):t<=11?20:1))continue;
     if(t>=22&&fight(t,s)>=INF)continue;if(t==34&&(!s.water||s.atk+s.def<54))continue;if(t==21&&s.atk+s.def<54)continue;}
    auto offer=[&](Path a){if(!safe(s,id,n,a))return;State z=s;use(z,id,n,a,nullptr);
     u64 shape=q.shape^(id<450?mixer(id+576):0);
     u64 hash=mixer(shape)^mixer(z.pos+256ull*(z.shoe+16*(z.fly+2*(z.k[0]+4*(z.k[1]+4*(z.k[2]+4*(z.gold+512ull*(z.ev%5))))))));
     auto[it,fresh]=dedup.emplace(hash,cand.size());Child h{move(z),pi,{id,a},shape,{},-INF,-INF};
     if(fresh)cand.push_back(move(h));else if(h.s.hp>cand[it->second].s.hp)cand[it->second]=move(h);};
    if(t>=35){auto a=pathTo(s,n,6),b=pathTo(s,n,216);offer(a);if(a.stand!=b.stand)offer(b);}
    else{Path a=pathTo(s,n,p);offer(a);if(a.stand>=0&&t>=13&&t<=21){a.kind=2;a.extra=zone[n.v][p];offer(a);}}
   }
  }
  for(auto&v:cand){auto&q=beam[v.parent];auto&s=v.s;Order policy=q.order;
   auto r=s.won?Rec{}:simulateFrom(policy,s);if(s.won){r.hp=s.hp;r.value=1000000+s.hp+min(4,s.gold)*changeWorth;}
   if(!s.won&&r.value<900000&&ri(4)==0){auto alt=initial;auto b=simulateFrom(alt,s);if(b.value>r.value){r=move(b);policy=move(alt);}}
   if(r.value>=900000){v.real=r.hp;if(r.hp>best){store(q,v.m,policy,r.hp);best=r.hp;cerr<<"d "<<d<<" hp "<<best<<"\n";}}
   v.val=r.value;
   if(!s.won&&r.value>=900000){Order remain=r.seq;bool used[NT]={};for(int id:remain)used[id]=true;for(int id:policy)if(!used[id]&&(id>=546||!s.done[id]))remain.push_back(id);
    // A normalized sequence can choose different stands. Retain both policy
    // styles across branches instead of assuming normalization is neutral.
    if(ri(100)<48){auto check=simulateFrom(remain,s);if(check.value>=r.value){policy=move(remain);v.val=check.value;if(check.hp>best){store(q,v.m,policy,check.hp);best=check.hp;cerr<<"d "<<d<<" hp "<<best<<"\n";}}}
   }
   v.o=move(policy);
  }
  vector<int>idx(cand.size());iota(idx.begin(),idx.end(),0);vector<double>rank(cand.size());for(int i=0;i<(int)cand.size();i++)rank[i]=cand[i].val+ri(spread+1);
  sort(idx.begin(),idx.end(),[&](int a,int b){return rank[a]>rank[b];});vector<RN> dest;unordered_map<u64,int> sets;
  for(int k:idx){auto&v=cand[k];if(v.s.won||sets[v.shape]++>=max(2,width/8))continue;trace.push_back({beam[v.parent].tr,v.m});dest.push_back({move(v.s),(int)trace.size()-1,v.shape,move(v.o),v.val});if((int)dest.size()>=width)break;}
  beam=move(dest);if(d%12==11)cerr<<"step "<<d+1<<" best "<<best<<" candidates "<<cand.size()<<"\n";
 }
}
#endif
