#define main priority_search_main
#include "search.cpp"
#undef main
// Local sequencing search: compare all reinsertions of a selected trip/cluster.
// Complete but losing candidates can guide the search; only positive native replays count.
struct Sol{Order o,ex;Result r;};
Sol test(Order o){Order ex;ex.reserve(205);Result r=evaluate(o,nullptr,&ex);return {move(o),move(ex),r};}
Sol clean(const Sol&s){Order o=s.o;normalize(o,s.ex);auto t=test(move(o));return t.r.value>=s.r.value?t:s;}
int keypos(int id){return id<450?gc[id]:-1;}
int region(int p,int offx,int offy,int q){if(p<0)return -1;return (p%15+offx)/q+12*((p/15+offy)/q);}
int main(int ac,char**av){
 if(ac<5)return 2;init();loadbase();Order order;rng.seed(stoul(av[2]));initOrder(order,av[1]);string name=av[4];auto best=clean(test(order)),cur=best;int iterations=stoi(av[3]),stale=0;
 save(name,best.o,best.r);vector<Sol>pool={best};
 for(int iter=0;iter<iterations;iter++){
  if(stale>=55+ri(85)){
   cur=ri(3)?best:pool[ri(pool.size())];Order x=cur.o;
   for(int a=0;a<3+ri(5);a++)targeted(x);auto t=test(move(x));if(t.r.value>best.r.value-6500)cur=clean(t);stale=0;
  }
  int n=cur.o.size(),op=ri(15),i=ri(n),nx=cur.ex.size();if(!nx)break;
  int anchor=ri(100)<84?cur.ex[ri(nx)]:cur.o[i];Order cut,rest;
  auto pos=find(cur.o.begin(),cur.o.end(),anchor)-cur.o.begin();
  bool selected[NT]={};
  if(op<4) selected[anchor]=true;
  else if(op<8){
   int start=ri(nx),length=op==4?2:op==5?3:op==6?4+ri(4):6+ri(12);for(int j=start;j<min(nx,start+length);j++)selected[cur.ex[j]]=true;
  }else if(op<11){
   int p=keypos(anchor);if(p<0)continue;int offx=ri(5),offy=ri(5),q=op==8?3:op==9?4:5,rg=region(p,offx,offy,q);
   int j=0,start=ri(nx+1)/3,end=nx-ri(nx+1)/3;
   for(int id:cur.ex){if(j>=start&&j<=end&&region(keypos(id),offx,offy,q)==rg)selected[id]=true;j++;}
  }else if(op==11){
   int t=gtype[anchor];if(t>=35){int a=ri(nx),num=1+ri(10);for(int j=a;j<nx&&num;j++)if(gtype[cur.ex[j]]==t){selected[cur.ex[j]]=true;num--;}}
   else{selected[anchor]=true;if(gc[anchor]>=0&&(t==8||t==9)){selected[gc[anchor]]=true;selected[gc[anchor]+225]=true;}}
  }else if(op==12){
   int nrem=2+ri(6);for(int j=0;j<nrem;j++){int a=cur.ex[ri(nx)];if(a!=BOSS)selected[a]=true;}
  }else if(op==13){
   int p=keypos(anchor);if(p<0)continue;int radius=2+ri(4);for(int id:cur.ex)if(keypos(id)>=0&&manh(keypos(id),p)<=radius)selected[id]=true;
  }else{
   int a=ri(nx);int p=keypos(cur.ex[a]);if(p<0)continue;int radius=2+ri(3),maxj=min(nx,a+6+ri(35));for(int j=a;j<maxj;j++)if(gc[cur.ex[j]]>=0&&manh(p,gc[cur.ex[j]])<=radius)selected[cur.ex[j]]=true;
  }
  for(int x:cur.o)(selected[x]?cut:rest).push_back(x);if(cut.empty())continue;
  if(cut.size()>1&&ri(4)==0){if(ri(3))reverse(cut.begin(),cut.end());else shuffle(cut.begin(),cut.end(),rng);}
  auto step=cur;int tries=0,bost=find(rest.begin(),rest.end(),BOSS)-rest.begin();vector<int>indices(rest.size()+1);iota(indices.begin(),indices.end(),0);shuffle(indices.begin(),indices.end(),rng);
  double temp=ac>5?stod(av[5]):140;int threshold=ri(5)==0?-(int)(temp*abs(log((ri(10000)+1)/10001.))):0;
  int tall=-INF;bool side=false;
  for(int a:indices){
   if(a>bost+2&&ri(10))continue;
   if(++tries>85+((op<6)?50:0))break;
   Order o=rest;o.insert(o.begin()+a,cut.begin(),cut.end());auto t=test(move(o));int v=t.r.value;
   if(v>tall||(v==tall&&ri(5)==0)){tall=v;side=v>=cur.r.value+threshold;step=move(t);}
   if(v>best.r.value+400&&ri(2))break;
  }
  if(side)cur=clean(step);
  if(cur.r.value>best.r.value){best=cur;save(name,best.o,best.r);stale=0; if(pool.size()<12)pool.push_back(best);else pool[ri(pool.size())]=best;}
  else stale++;
  if(iter%500==0)cerr<<iter<<" best "<<best.r.value<<" hp "<<best.r.hp<<" walk "<<best.r.walk<<"\n";
 }
 return 0;
}
