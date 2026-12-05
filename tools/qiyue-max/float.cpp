// Exact placement of a small set of movable interactions within a fixed backbone.
// Each (backbone index, floating subset) keeps a separate frontier: a delayed
// potion or upgrade survives even when its advantage appears fifty events later.
#define QIYUE_BAND_LIBRARY
#include "band.cpp"
struct Part{State s;int tr=-1;Choice c{};double rank=0;};
struct Cell{vector<Part> v;unordered_map<int,int> lookup;
 void put(Part x){auto&s=x.s;int k=s.pos+225*(s.shoe+16*(s.fly+2*s.gold));auto[it,fresh]=lookup.emplace(k,v.size());
  if(fresh)v.push_back(move(x));else if(x.s.hp>v[it->second].s.hp)v[it->second]=move(x);}
 void clear(){v.clear();lookup.clear();}
};
int datatype(int id){return id>=1000?38:gtype[id];}
int coordinate(int id){return id>=450?-1:gc[id];}
bool removable(int t){return t==4||t==5||t==6||t==12||(t>=13&&t<=19)||(t>=22&&t<=29)||(t>=35);}
struct Setup{vector<int> spine,fl;int required=0;};
Setup arrange(vector<Action>&a,int nf){
 int n=a.size()-1;vector<int> slots(n);iota(slots.begin(),slots.end(),0);shuffle(slots.begin(),slots.end(),rng);
 int style=ri(9),anchor=ri(n);vector<int> focus;if(style==0)focus={26};if(style==1)focus={32,33,20};if(style==2)focus={8,9,10,11};
 if(style==3)focus={4,5,6,35,36,37};if(style==4)focus={38,21,16};
 for(int i:slots)if(find(focus.begin(),focus.end(),datatype(a[i].id))!=focus.end()){anchor=i;break;}
 vector<int> selected={anchor};int p=coordinate(a[anchor].id),t=datatype(a[anchor].id);
 vector<pair<int,int>> priority;for(int i:slots)if(i!=anchor){int q=coordinate(a[i].id),v=datatype(a[i].id),c=ri(110);
  if(style==0)c+=((v>=13&&v<=16)?-70:30)+min(45,abs(i-anchor))+(p<0||q<0?35:manh(p,q)*3);
  else if(style==1)c+=(v==8||v==10||v==32||v==33||v==20?-60:0)+min(40,abs(i-anchor)/2);
  else if(style==2)c+=(v>=22&&v<=33||v==17?-30:10)+min(35,abs(i-anchor));
  else if(style==3)c+=((t>=4&&t<=6&&v==t+31)||(t>=35&&t<=37&&v==t-31)?-170:0)+(v>=4&&v<=6?-25:5);
  else if(style==4)c+=(v>=13&&v<=16||v==38||v==21?-55:0);
  else if(style==5)c+=abs(i-anchor)*6;
  else if(style==6)c+=(p<0||q<0?40:manh(p,q)*10);
  priority.emplace_back(c,i);
 }
 sort(priority.begin(),priority.end());for(int j=0;j<nf-1;j++)selected.push_back(priority[j].second);
 Setup s;set<int> present;for(auto&z:a)present.insert(z.id);
 if(ri(100)<36){Order miss;for(int id:base){if(present.count(id)||id>=546)continue;int tt=gtype[id];if(tt>=35&&ri(5))continue;miss.push_back(id);}
  if(!miss.empty()){int m=miss[ri(miss.size())];if(p>=0&&ri(3)){for(int j=0;j<7;j++){int v=miss[ri(miss.size())];if(coordinate(v)>=0&&(coordinate(m)<0||manh(p,gc[v])<manh(p,gc[m])))m=v;}}selected.back()=a.size();a.push_back({m,0,1});}}
 for(int j:selected){int k=s.fl.size();s.fl.push_back(j);int v=datatype(a[j].id);if(!a[j].optional&&(!removable(v)||ri(100)<50))s.required|=1<<k;}
 for(int j=0;j<=n;j++)if(find(selected.begin(),selected.end(),j)==selected.end())s.spine.push_back(j);
 return s;
}
int chainCore(const vector<Action>&a,const vector<int>&spine,const vector<vector<int>>&chains,int required,int limit,int price,const string&out,int threshold,int lo,int hi,const State*initial=nullptr,const Log*history=nullptr){
 int nf=chains.size(),nm=1;vector<int>stride(nf);for(int k=0;k<nf;k++){stride[k]=nm;nm*=1+chains[k].size();}
 vector<Cell> now(nm),next(nm);Part root;if(initial)root.s=*initial;now[0].put(move(root));vector<Trace> trace;
 int best=-INF,bestPath=-1;int flyPrice=price*2;
 for(int i=0;i<(int)spine.size();i++){int fixed=spine[i],hint=-1;
  for(int j=i;j<(int)spine.size()&&j<i+4;j++){int p=coordinate(a[spine[j]].id);if(p>=0){hint=p;break;}}
  for(int m=0;m<nm;m++){auto &cell=now[m];auto &v=cell.v;
   for(auto&x:v){auto&s=x.s;x.rank=s.hp*(s.water?.5:1.)+40*s.gold+(40+s.ev*.72)*s.shoe+(100+s.ev*.95)*s.fly;
    if(hint>=0)x.rank-=max(0,manh(s.pos,hint)-1)*(1+s.ev*.06);x.rank-=max(0,180-s.hp)*.20;}
   if((int)v.size()>limit){
    sort(v.begin(),v.end(),[](auto&a,auto&b){return a.rank>b.rank;});
    bool tool[2][16]={};vector<Part> keep;keep.reserve(limit);vector<bool> taken(v.size());int slots=max(2,limit*2/3);
    for(int j=0;j<(int)v.size()&&(int)keep.size()<slots;j++){auto&s=v[j].s;int f=min(1,s.fly),h=min(15,s.shoe);if(tool[f][h])continue;
     tool[f][h]=true;taken[j]=true;keep.push_back(move(v[j]));}
    for(int j=0;j<(int)v.size()&&(int)keep.size()<limit;j++)if(!taken[j])keep.push_back(move(v[j]));v=move(keep);
   }
   for(auto&x:v){
    if(x.c.si||x.tr>=0||i||m){trace.push_back({x.tr,x.c});x.tr=trace.size()-1;}
    auto &s=x.s;auto &nav=navFor(s,price,flyPrice);
    auto visitAction=[&](int at,Cell&dest,bool terminal){
     const auto&actn=a[at];int id=actn.id,t=datatype(id);
     auto offer=[&](const Path&p,int q){
      if(p.stand>=0&&nav.loss[p.stand]>=s.hp)return;
      Part b;b.s=s;act(b.s,id,q,&nav,p);if(id!=BOSS&&b.s.hp<=0)return;
      b.tr=x.tr;b.c={(short)at,(short)q,(short)price,(short)flyPrice,p};
      if(terminal){if(b.s.hp>best){best=b.s.hp;trace.push_back({b.tr,b.c});bestPath=trace.size()-1;}}else dest.put(move(b));
     };
     if(id>=1000)offer(Path{},0);if(!available(s,id))return;
     bool item=t>=13&&t<=21;
     auto target=[&](int g){for(int d=0;d<4;d++){int u=adj[g][d^1];if(u<0||nav.cost[u]>=INF||!direct(u,g,d))continue;
      Path p{u,d,item?1:3,0,g,0};
      if(id>=1000){int h=min(51-s.treas,s.gold/5);
       if(h>0){offer(p,h);if(actn.qty<h)offer(p,max(1,actn.qty));if(h>1&&actn.qty!=1)offer(p,1);}}
      else {offer(p,0);if(t>=35&&s.hp<550&&s.gold>=sale[t-35]+5&&s.treas<50)offer(p,1);
       if(item){p.kind=2;p.extra=zone[nav.v][g];offer(p,0);}}
     }};
     if(t>=35){target(6);target(216);}else target(gc[id]);
    };
    bool last=a[fixed].id==BOSS,ready=true;
    for(int k=0;k<nf;k++){int j=m/stride[k]%(chains[k].size()+1);
     if(j<(int)chains[k].size()){if(required&(1<<k))ready=false;
      if(i>=lo&&i<=hi)visitAction(chains[k][j],now[m+stride[k]],false);}}
    if((!last&&i<hi)||ready)visitAction(fixed,next[m],last);
   }
   cell.clear();
  }
  now.swap(next);
 }
 if(best>threshold){vector<Choice> cc;for(int t=bestPath;t>=0;t=trace[t].prev)cc.push_back(trace[t].c);reverse(cc.begin(),cc.end());State s;if(initial)s=*initial;Log l;if(history)l=*history;
  for(auto&c:cc){auto&n=navFor(s,c.price,c.flyPrice);act(s,a[c.si].id,c.qty,&n,c.path,&l);}
  if(s.hp!=best||!s.won)throw runtime_error("float traceback mismatch");ofstream f(out+".txt");f<<s.hp<<" 1 "<<s.hp<<' '<<s.minhp<<" 27 27 "<<s.dmgWalk<<' '<<s.dmgBat<<' '<<s.gold<<'\n';
  for(auto&k:l.keys)f<<k<<' ';f<<'\n';ofstream o(out+".ord");for(size_t j=0;j<l.actions.size();j++){f<<l.actions[j];o<<l.actions[j]<<' ';for(int k:l.snapshots[j])f<<' '<<k;f<<'\n';}o<<'\n';
 }return best;
}
int floating(vector<Action>a,int nf,int limit,int price,const string&out,int threshold){
 auto z=arrange(a,nf);vector<vector<int>> chains;for(int j:z.fl)chains.push_back({j});
 return chainCore(a,z.spine,chains,z.required,limit,price,out,threshold,0,z.spine.size());
}
int fileScore(const string&file){ifstream f(file);int v,w,h;if(!(f>>v>>w>>h)||!w)throw runtime_error("invalid seed");return h;}
#ifndef QIYUE_FLOAT_LIBRARY
int main(int ac,char**av){if(ac<5)return 2;init();loadbase();rng.seed(stoul(av[2]));string input=av[1],out=av[4];int rounds=stoi(av[3]),cap=ac>5?stoi(av[5]):12;
 int best=fileScore(input);for(int it=0;it<rounds;it++){auto a=readPlan(input);int nf=2+ri(3),price=ri(5)?160+ri(170):330+ri(120);int sc=floating(move(a),nf,cap,price,out,best);
  if(sc>best){best=sc;input=out+".txt";cerr<<it<<" HP "<<best<<" floats "<<nf<<"\n";}
  if(it%100==99)cerr<<"round "<<it+1<<" best "<<best<<"\n";
 }
}
#endif
