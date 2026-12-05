// Replan the whole uncollected map from a real prefix. A legal cash-out and
// exit is evaluated throughout the beam, including optional post-water potions.
#define QIYUE_BAND_LIBRARY
#include "band.cpp"
int datatype(int id){return id>=1000?38:gtype[id];}
int coordinate(int id){return id>=450?-1:gc[id];}
struct FN{State s;int tr=-1;Choice c{};double account=0,progress=0,rank=0;u64 set=0;};
struct Begin{State s;Log l;int ref[NT],start;};
Begin loadPrefix(string file,int cut){
 Begin b;fill(b.ref,b.ref+NT,300);b.start=cut;ifstream f(file);string line;getline(f,line);getline(f,line);istringstream in(line);vector<string>keys;string k;while(in>>k)keys.push_back(k);
 static Nav fake{};int j=0,lastend=0,minhp=500;while(getline(f,line)){istringstream row(line);int id;array<int,12> p;
  if(!(row>>id))continue;for(int &v:p)row>>v;b.ref[id]=j;if(j++>=cut)continue;
  Path a{b.s.pos,0,3,0,id<450?gc[id]:216,0};apply(b.s,id,fake,a,nullptr);if(id>=546)b.s.treas++;
  b.s.pos=p[1];b.s.hp=p[2];b.s.atk=p[3];b.s.def=p[4];b.s.gold=p[5];for(int z=0;z<3;z++)b.s.k[z]=p[6+z];
  b.s.shoe=p[9];b.s.fly=p[10];b.s.ev=p[11];minhp=min(minhp,b.s.hp);b.s.minhp=b.s.beforeMin=minhp;
  b.l.actions.push_back(id);b.l.snapshots.push_back(p);lastend=p[0];
 }b.l.keys.assign(keys.begin(),keys.begin()+lastend);return b;
}
int main(int ac,char**av){if(ac<6)return 2;init();loadbase();int cut=stoi(av[2]),width=stoi(av[3]),seed=stoi(av[4]);rng.seed(seed);string out=av[5];int mode=ac>6?stoi(av[6]):0,fee=ac>7?stoi(av[7]):220;
 auto b=loadPrefix(av[1],cut);vector<FN> cur(1),nx;cur[0].s=b.s;vector<Trace> links;
 double fair[NT]={};State peak;peak.atk=peak.def=27;peak.hp=0;
 for(int id:base){int t=gtype[id];if(t>=8&&t<=11)fair[id]=-40*(t<=9?(stage[id]?6:3):20);
  else if(t>=13&&t<=16)fair[id]=id==9?400:pot[t];else if(t==17)fair[id]=400;
  else if(t>=22&&t<=33){int loss=t==29?285:t==32?1984:fight(t,peak);fair[id]=max(0,80*mnReward[t]-loss);}
 }
 Order physical;for(int id:base)if(id<450&&id!=SP&&id!=BOSS&&!b.s.done[id])physical.push_back(id);
 int best=-INF,depth=0;unordered_map<u64,int> dedup;vector<int> post={9,54,114,20,82,110,142,141,83};
 auto saveFound=[&](const FN&v,const vector<Choice>&suffix,int score){
  vector<Choice> seq;for(int k=v.tr;k>=0;k=links[k].prev)seq.push_back(links[k].c);reverse(seq.begin(),seq.end());seq.insert(seq.end(),suffix.begin(),suffix.end());
  Log l=b.l;State s=b.s;for(auto&c:seq){auto&n=navFor(s,c.price,c.flyPrice);act(s,c.si,c.qty,&n,c.path,&l);}
  if(!s.won||s.hp!=score||s.beforeMin<=0)throw runtime_error("finish traceback mismatch");
  ofstream f(out+".txt");f<<score<<" 1 "<<score<<' '<<min(score,s.beforeMin)<<" 27 27 "<<s.dmgWalk<<' '<<s.dmgBat<<' '<<s.gold<<'\n';
  for(auto&k:l.keys)f<<k<<' ';f<<'\n';ofstream o(out+".ord");for(size_t i=0;i<l.actions.size();i++){f<<l.actions[i];o<<l.actions[i]<<' ';for(int z:l.snapshots[i])f<<' '<<z;f<<'\n';}o<<'\n';
 };
 auto closeRoute=[&](const FN&v){auto&s=v.s;if(s.atk+s.def!=54||!s.done[126])return;
  for(int templateId=0;templateId<4;templateId++){
   State w=s;vector<Choice> end;bool fail=false;
   auto step=[&](int id,int qty,int hint){auto&n=navFor(w,fee,fee*2);Path p;
    if(id>=1000){auto a=pathTo(w,n,216,hint),b=pathTo(w,n,6,hint);p=a.score<b.score?a:b;}else p=pathTo(w,n,gc[id],hint);
    if(p.stand<0||w.hp<=n.loss[p.stand])return false;act(w,id,qty,&n,p);end.push_back({(short)id,(short)qty,(short)fee,(short)(fee*2),p});return w.hp>0||id==BOSS;};
   if(templateId!=3&&w.gold>=5){int h=min(51-w.treas,w.gold/5);if(h&&!step(1000,h,SP))continue;}
   if(!step(SP,0,9))continue;
   if(!w.done[9]&&!step(9,0,54))continue;
   if(templateId>0)for(int id:post){if(id==9||w.done[id]||id!=54&&templateId==1)continue;
    auto copy=w;auto size=end.size();if(!step(id,0,BOSS)){w=copy;end.resize(size);}
   }
   if(!step(BOSS,0,-1))continue;if(w.hp>best){best=w.hp;saveFound(v,end,best);if(best>=0||best%6==0)cerr<<"depth "<<depth<<" hp "<<best<<"\n";}
  }
 };
 for(depth=0;depth<155-cut/2&&!cur.empty();depth++){
  nx.clear();dedup.clear();vector<int> endings;
  for(int i=0;i<(int)cur.size();i++)if(cur[i].s.atk+cur[i].s.def==54&&cur[i].s.done[126])endings.push_back(i);
  sort(endings.begin(),endings.end(),[&](int i,int j){auto f=[&](const State&s){return s.hp+200*(s.gold/5)+s.shoe*45+s.fly*90-15*min(manh(s.pos,6),manh(s.pos,216));};return f(cur[i].s)>f(cur[j].s);});
  for(int i=0;i<min((int)endings.size(),96);i++)closeRoute(cur[endings[i]]);
  for(auto&q:cur){auto&s=q.s;auto&nav=navFor(s,fee,fee*2);
   auto transition=[&](int id,int qty){int t=datatype(id),p=coordinate(id);if(id<1000&&(s.done[id]||!available(s,id)))return;
    if(t>=35&&t<=37&&s.k[t-35]>=2)return;
    if(id>=1000&&s.gold<qty*5)return;
    if(t==26&&fight(t,s)>900+40*mnReward[t]&&s.atk+s.def>=51&&mode!=3)return;
    auto attempt=[&](Path a){
     if(a.stand<0||s.hp<=nav.loss[a.stand])return;FN v;v.s=s;act(v.s,id,qty,&nav,a);if(v.s.hp<=0)return;
     const State&w=v.s;v.tr=q.tr;v.c={(short)id,(short)qty,(short)fee,(short)(fee*2),a};
     double actual=w.hp-s.hp+40*(w.gold-s.gold);v.account=q.account+actual-(id<NT?fair[id]:0);
     // Purchases of keys and shoes are not mandatory. A held tool can still save
     // a door or a long walk. Remaining potions and battle gold already have value.
     double pr=id<450?(t>=13&&t<=17||t>=22?min(950.,max(0.,fair[id]))*.13:(t>=8&&t<=11?180:0)):0;
     if(id<450&&b.ref[id]<250){double ahead=max(0,b.ref[id]-cut-depth);pr+=(mode==1?130:mode==2?37:mode==3?0:78)/(1.+ahead*.04);}
     v.progress=q.progress+pr;
     double hbonus=(w.done[126]?min(w.hp,900)*.07:min(w.hp,2450)*.18)-max(0,350-w.hp)*.7;
     v.rank=v.account+v.progress+hbonus+(w.atk+w.def-20)*(mode==2?80:160)+120*!!w.done[126]+60*!!w.done[98]+150*w.coin
       +(50+.55*w.ev)*w.shoe+(105+.8*w.ev)*w.fly+55*w.k[0]+75*w.k[1]+65*w.k[2]+min(w.gold,35)*(mode==3?13:5);
     if(id<450)v.set=q.set^mixer(id+1301);else v.set=q.set;
     v.rank+=int(mixer(v.set+v.s.pos+seed)%61);
     u64 kh=mixer(v.set)^mixer(w.pos+256ull*(w.shoe+16*(w.fly+2*(w.k[0]+4*(w.k[1]+4*(w.k[2]+4*(w.gold/3+256*(w.ev%5))))))));
     auto[it,fresh]=dedup.emplace(kh,nx.size());if(fresh)nx.push_back(move(v));else if(v.rank>nx[it->second].rank)nx[it->second]=move(v);
    };
    if(t>=35){auto a=pathTo(s,nav,6),b=pathTo(s,nav,216);attempt(a);if(b.stand!=a.stand)attempt(b);}
    else{auto a=pathTo(s,nav,p);attempt(a);if(a.stand>=0&&t>=13&&t<=21){a.kind=2;a.extra=zone[nav.v][p];attempt(a);}}
   };
   for(int id:physical)transition(id,0);
   for(int k=0;k<3;k++){int j=450+32*k,last=j+(k==1?13:9);while(j<last&&s.done[j])j++;if(j<last)transition(j,0);}
   if(s.hp<(s.done[126]?720:2300)&&s.gold>=5&&s.treas<47){transition(1000,1);if(s.gold>=15)transition(1000,3);}
  }
  if(nx.empty())break;vector<int> ids(nx.size());iota(ids.begin(),ids.end(),0);
  sort(ids.begin(),ids.end(),[&](int i,int j){return nx[i].rank>nx[j].rank;});
  cur.clear();unordered_map<u64,int> sets;unordered_map<int,int> bins;
  for(int id:ids){auto &v=nx[id];auto&s=v.s;int sector=s.pos%15/4+4*(s.pos/15/4);
   int bucket=sector+16*(s.atk-10+18*(s.def-10+18*(min(6,s.gold/24)+7*!!s.done[126])));
   if(sets[v.set]>=max(3,width/210)||bins[bucket]>=max(15,width/16))continue;
   sets[v.set]++;bins[bucket]++;int tr=links.size();links.push_back({v.tr,v.c});v.tr=tr;cur.push_back(move(v));if((int)cur.size()>=width)break;
  }
  if(depth%12==11)cerr<<"step "<<depth+1<<" labels "<<cur.size()<<" best "<<best<<"\n";
 }
 cerr<<"best "<<best<<" from prefix "<<cut<<"\n";
}
