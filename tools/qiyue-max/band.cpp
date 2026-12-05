// Permute nearby interactions jointly, carrying actual HP, money, position and tools.
// Merchant healing is a quantity decision; late cash-outs absorb unused early gold.
#define main priority_search_main
#include "search.cpp"
#undef main
struct Action {int id;double delta;int optional=0,qty=0;};
vector<Action> readPlan(const string &path){
 ifstream f(path);string line;getline(f,line);getline(f,line);vector<Action> a;double prev=700;bool water=false;
 while(getline(f,line)){istringstream row(line);int id,end,p,h,at,de,g,y,b,r,sh,fl,ev;if(!(row>>id>>end>>p>>h>>at>>de>>g>>y>>b>>r>>sh>>fl>>ev))continue;
  if(id==SP)water=true;double worth=h*(water?.5:1.)+40*g+90*sh+160*fl;
  if(id>=546 && !a.empty()&&a.back().id>=1000){a.back().delta+=worth-prev;a.back().qty++;}
  else a.push_back({id>=546?1000+(int)a.size():id,worth-prev,0,id>=546?1:0});
  prev=worth;
 }return a;
}
struct Choice{short si,qty,price,flyPrice;Path path;};
struct Trace{int prev;Choice c;};
struct Node{State s;int first=0,track=-1;u64 mask=0;double norm=0,rank=0;};
struct Cand{Node n;Choice c;};
int available(const State&s,int id){
 if(id>=1000)return 1;int t=gtype[id],p=gc[id];
 if(t<35){if(s.m[p]!=t||(stage[id]&&!s.done[p])||(t<7&&!s.k[t-4]))return 0;
  if(t>=8&&t<=12&&s.gold<(t<=9?(stage[id]?6:3):t<=11?20:1))return 0;
  if(t>=22&&fight(t,s)>=INF)return 0;if(t==34&&(!s.water||s.atk!=27||s.def!=27))return 0;
 }else if(s.gold<sale[t-35])return 0;
 return 1;
}
void buyHere(State&s,const Path&p,Log*l){
 int id=546+s.treas++;if(id>=NT)throw runtime_error("too many heals");s.done[id]=1;s.gold-=5;s.health(200);s.ng++;
 if(l){l->keys.push_back(dr[p.dir]);l->keys.push_back("choose4");l->keys.push_back("choose5");l->actions.push_back(id);
 l->snapshots.push_back({(int)l->keys.size(),s.pos,s.hp,s.atk,s.def,s.gold,s.k[0],s.k[1],s.k[2],s.shoe,s.fly,s.ev});}
}
void act(State&s,int id,int qty,const Nav*n,const Path&p,Log*l=nullptr){
 if(id>=1000){if(!qty)return;apply(s,546+s.treas++,*n,p,l);qty--;}
 else apply(s,id,*n,p,l);
 while(qty--)buyHere(s,p,l);
}
bool allowSkip;
u64 ident(const Node&n){
 const State&s=n.s;u64 vars=s.pos+225ull*(s.shoe+16*(s.fly+2*(s.gold+512ull*(n.first+256*(s.water!=0)))));
 u64 h=mixer(vars)^mixer(n.mask);
 if(allowSkip)h^=mixer(s.mapHash+mixer(s.ev+256*(s.k[0]+16*(s.k[1]+16*s.k[2]))));
 return h;
}
void optionals(vector<Action>&a,int count,int lo=0,int hi=1000){
 set<int> in;for(auto &v:a)in.insert(v.id);
 // Mark spatially useful detours and avoid paying for unnecessary doors.
 vector<int> optional;
 for(int j=max(2,lo);j<min(hi,(int)a.size()-1);j++){int id=a[j].id;if(id>=1000)continue;int t=gtype[id];
  if((t>=4&&t<=6)||t==12||t==18||(t>=22&&t<=29)||(t>=35&&t<=37))optional.push_back(j);
 }
 shuffle(optional.begin(),optional.end(),rng);for(int j=0;j<min((int)optional.size(),count+2);j++)a[optional[j]].optional=1;
 Order missing;for(int id:base){if(in.count(id)||id>=546)continue;if(id>=450&&ri(5))continue;missing.push_back(id);}
 shuffle(missing.begin(),missing.end(),rng);
 int added=0;for(int id:missing){if(added>=count)break;int t=gtype[id],p=gc[id],pos=0,best=INF;
  int left=max(1,lo),right=min((int)a.size()-2,hi);if(left>=right)break;pos=left;
  if(t>=35){int j=ri(right-left);for(int k=0;k<right-left;k++){int i=left+(j+k)%(right-left),v=a[i].id;if(v>=450){pos=i;break;}}}
  else{for(int j=left;j<right;j++){int v=a[j].id;if(v>=450||gc[v]<0)continue;int score=manh(p,gc[v])*13+ri(80);if(score<best){best=score;pos=j;}}if(best>105)continue;}
  a.insert(a.begin()+pos,{id,0,1});added++;
 }
}
#ifndef QIYUE_BAND_LIBRARY
int main(int ac,char**av){
 if(ac<6){cerr<<"band seed.txt outstem width window seed [price]\n";return 2;}
 init();loadbase();auto a=readPlan(av[1]);if(a.empty()||a.back().id!=BOSS)return 3;
 int width=stoi(av[3]),window=stoi(av[4]),price=ac>6?stoi(av[6]):220; rng.seed(stoul(av[5]));
 int lo=ac>8?stoi(av[8]):0,hi=ac>9?stoi(av[9]):1000;int guide=ac>10?stoi(av[10]):0;
 if(ac>7&&stoi(av[7])>0){allowSkip=true;int k=a.size();optionals(a,stoi(av[7]),lo,hi);hi+=a.size()-k;}
 vector<Trace> trace;vector<Node> beam(1);vector<Cand> cs;unordered_map<u64,int> index;
 for(int depth=0;depth<(int)a.size();depth++){
  cs.clear();index.clear();
  for(const auto &par:beam){auto &s=par.s;int first=par.first;
   auto &n=navFor(s,price,price*2);int last=min((int)a.size(),first<lo||first>=hi?first+1:min(hi,first+window));
   for(int j=first;j<last;j++){u64 bit=1ull<<(j-first);if(par.mask&bit)continue;int id=a[j].id;
    if(id==BOSS&&depth+1!=(int)a.size())continue;
    int t=id>=1000?38:gtype[id];bool shop=t>=35,item=t>=13&&t<=21;
    u64 mask=par.mask|bit;int f=first;while(mask&1){mask>>=1;f++;}
    double norm=par.norm+a[j].delta;
    auto offer=[&](const Path&p,int qty){
     if(p.stand>=0&&n.loss[p.stand]>=s.hp)return;
     Node x;x.s=s;if(qty>=0)act(x.s,id,qty,&n,p);if(x.s.hp<=0&&id!=BOSS)return;
     x.first=f;x.mask=mask;x.track=par.track;x.norm=norm;
     x.rank=x.s.hp*(x.s.water?.5:1.)+40*x.s.gold+90*x.s.shoe+160*x.s.fly-norm;
     if(id!=BOSS){x.rank-=.28*max(0,320-x.s.hp);x.rank+=.02*x.s.hp/(1.+abs(x.s.hp)/2600.);}
     if(guide&&first>=lo&&first<hi&&id!=BOSS){int v=x.s.pos;double future=0,weight=1;for(int k=f;k<min({hi+1,(int)a.size(),f+24});k++){
      if((mask>>(k-f))&1)continue;int idt=a[k].id;if(idt>=450)continue;int p=gc[idt];future+=weight*max(0,manh(v,p)-1);v=p;weight*=.88;
     }x.rank-=future*guide*.1*(1+x.s.ev/6);}
     if(id==BOSS)x.rank=x.s.hp;
     u64 k=ident(x);auto [it,ins]=index.emplace(k,cs.size());
     Choice c{(short)j,(short)qty,(short)price,(short)(price*2),p};
     if(ins)cs.push_back({x,c});else if(x.rank>cs[it->second].n.rank)cs[it->second]={x,c};
    };
    if(a[j].optional)offer(Path{},-1);
    if(!available(s,id))continue;
    if(id>=1000)offer(Path{},0);
    auto visit=[&](int g){for(int d=0;d<4;d++){
     int u=adj[g][d^1];if(u<0||n.cost[u]>=INF||!direct(u,g,d))continue;
     Path p{u,d,item?1:3,0,g,0};
     if(id>=1000){
      int limit=min(51-s.treas,s.gold/5);
      for(int q:{1,2,4,limit})if(q>0&&q<=limit)offer(p,q);
     }else{offer(p,0);
      if(shop){int limit=min(51-s.treas,(s.gold-sale[t-35])/5);
       for(int q:{1,3,6,limit})if(q>0&&q<=limit)offer(p,q);}
      if(item){p.kind=2;p.extra=zone[n.v][g];offer(p,0);}
     }
    }};
    if(shop){visit(6);visit(216);}else visit(gc[id]);
   }
  }
  if(cs.empty()){cerr<<"no labels at "<<depth<<"/"<<a.size()<<"\n";return 1;}
  vector<int> idx(cs.size());iota(idx.begin(),idx.end(),0);
  int cut=min((int)idx.size(),width*10);
  auto cmp=[&](int i,int j){return cs[i].n.rank>cs[j].n.rank;};
  partial_sort(idx.begin(),idx.begin()+cut,idx.end(),cmp);
  unordered_map<u64,int> sets;beam.clear();int cap=max(4,width/(window<6?8:20));
  auto insert=[&](int k){auto&z=cs[k];trace.push_back({z.n.track,z.c});z.n.track=(int)trace.size()-1;beam.push_back(z.n);};
  for(int i=0;i<cut&&(int)beam.size()<width;i++){int k=idx[i];auto&z=cs[k].n;
   u64 subset=mixer(z.first)^z.mask;if(sets[subset]++>=cap)continue;insert(k);idx[i]=-1;}
  for(int i=0;i<cut&&(int)beam.size()<width;i++)if(idx[i]>=0)insert(idx[i]);
 }
 auto best=max_element(beam.begin(),beam.end(),[](auto&a,auto&b){return a.s.hp<b.s.hp;});vector<Choice> choices;
 for(int t=best->track;t>=0;t=trace[t].prev)choices.push_back(trace[t].c);reverse(choices.begin(),choices.end());
 State s;Log l;for(auto&c:choices){if(c.qty<0)continue;auto&n=navFor(s,c.price,c.flyPrice);act(s,a[c.si].id,c.qty,&n,c.path,&l);}
 if(s.hp!=best->s.hp||!s.won)throw runtime_error("trace mismatch");string out=av[2];
 ofstream file(out+".txt");file<<s.hp<<" 1 "<<s.hp<<' '<<s.minhp<<" 27 27 "<<s.dmgWalk<<' '<<s.dmgBat<<' '<<s.gold<<'\n';
 for(auto &key:l.keys)file<<key<<' ';file<<'\n';ofstream ord(out+".ord");
 for(size_t i=0;i<l.actions.size();i++){ord<<l.actions[i]<<' ';file<<l.actions[i];for(int z:l.snapshots[i])file<<' '<<z;file<<'\n';}ord<<'\n';
 cerr<<out<<" HP "<<s.hp<<" min before boss "<<s.beforeMin<<" walk "<<s.dmgWalk<<" heals "<<s.treas<<"\n";
}
#endif
