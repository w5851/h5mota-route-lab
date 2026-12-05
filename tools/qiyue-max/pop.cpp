#define main priority_search_main
#include "search.cpp"
#undef main
struct Sol{Order o,ex;Result r;};
Sol test(Order o){Order ex;ex.reserve(205);auto r=evaluate(o,nullptr,&ex);return {move(o),move(ex),r};}
Sol clean(const Sol&s){auto o=s.o;normalize(o,s.ex);auto v=test(move(o));return v.r.value>=s.r.value?v:s;}
// Rank-based population with order crossover. Regions and key stocks often
// have to change together; single local changes can lose an entire quadrant.
struct Entry{Sol x;int age=0;};
Order cross(const Sol&a,const Sol&b){
 bool keep[NT]={};int mode=ri(7),cut=ri(a.ex.size()),cut2=cut+ri(a.ex.size()-cut),px=ri(15),py=ri(15),rad=2+ri(9);
 if(mode==0||mode==1){for(int j=0;j<cut;j++)keep[a.ex[j]]=true;}
 else if(mode==2){for(int j=cut;j<cut2;j++)keep[a.ex[j]]=true;}
 else if(mode==3){for(int id:base)if(gc[id]>=0&&abs(gc[id]%15-px)+abs(gc[id]/15-py)<=rad)keep[id]=true;}
 else if(mode==4){int t=ri(12);for(int id:base)if((id<450?((gc[id]%15)/5+3*((gc[id]/15)/5)):9+min(3,gtype[id]-35))==t)keep[id]=true;}
 else {for(int id:base)keep[id]=ri(100)<(mode==5?25:68);}
 // Keep relative order in each parent, with uniform or contiguous merging.
 Order x,as,bs;for(int id:a.o)if(keep[id])as.push_back(id);for(int id:b.o)if(!keep[id])bs.push_back(id);
 if(mode<=1){x=as;x.insert(x.end(),bs.begin(),bs.end());}
 else if(mode==2){int p=ri(bs.size()+1);x=bs;x.insert(x.begin()+p,as.begin(),as.end());}
 else{int i=0,j=0;for(int id:a.o)x.push_back(keep[id]?as[i++]:bs[j++]);}
 return x;
}
int main(int ac,char**av){
 if(ac<5)return 2;init();loadbase();rng.seed(stoul(av[2]));int total=stoi(av[3]),P=40;string out=av[4];
 vector<Entry>pop;Sol best;
 for(int i=1;i<ac;i++){if(i!=1&&i<5)continue;Order o;initOrder(o,av[i]);auto x=clean(test(o));pop.push_back({x});if(!best.o.size()||x.r.value>best.r.value)best=x;}
 save(out,best.o,best.r);
 while(pop.size()<P){auto x=pop[ri(pop.size())].x;for(int i=0;i<3+ri(12);i++)targeted(x.o);pop.push_back({clean(test(x.o))});}
 for(int it=0;it<total;it++){
  int p=ri(P),q=ri(P);if(ri(100)<63){int a=ri(P);if(pop[a].x.r.value>pop[p].x.r.value)p=a;}
  if(ri(3)==0){int a=ri(P);if(pop[a].x.r.value>pop[q].x.r.value)q=a;}
  auto &src=pop[p].x;Order o;int dice=ri(100);
  if(dice<43)o=cross(src,pop[q].x);
  else o=src.o;
  if(dice>=25){int n=1+(ri(3)==0?1+ri(7):0);while(n--)targeted(o);}
  auto x=test(move(o));if(x.r.value<best.r.value-14000)continue;
  int local=ri(100)<18?25+ri(125):ri(5);if(dice<43&&x.r.value>best.r.value-2500)local+=50;
  for(int j=0;j<local;j++){auto v=x.o;targeted(v);auto t=test(move(v));if(t.r.value>=x.r.value)x=move(t);}
  if(ri(4)==0)x=clean(x);
  if(x.r.value>best.r.value){best=clean(x);save(out,best.o,best.r);}
  // Restrict replacement of close relatives to preserve distinct openings.
  int m=ri(P);long closest=-1;
  for(int k=0;k<9;k++){int h=ri(P);auto &v=pop[h].x;int matches=0;for(int j=0;j<min(x.ex.size(),v.ex.size());j+=4)if(x.ex[j]==v.ex[j])matches++;
   long s=matches*90-(v.r.value-x.r.value)/12+min(150,pop[h].age/55);if(s>closest){closest=s;m=h;}}
  pop[m].age++;if(x.r.value>=pop[m].x.r.value||ri(1000)<(pop[m].age>650?150:2)){pop[m]={move(x),0};}
  if(it%10000==9999){int w=ri(P);pop[w]={best};cerr<<it+1<<" "<<best.r.value<<" "<<best.r.hp<<" walk "<<best.r.walk<<"\n";}
 }return 0;
}
