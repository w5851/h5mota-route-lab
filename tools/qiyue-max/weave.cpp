// Variable-neighborhood DP: interleave whole ordered excursions, not just single stops.
#define QIYUE_FLOAT_LIBRARY
#include "float.cpp"
bool inSector(int p,int region){if(p<0)return false;int x=p%15,y=p/15;switch(region){
 case 0:return x<=5&&y<=7;case 1:return x>=9&&y<=6;case 2:return x>=11&&y>=8;case 3:return x<=5&&y>=8;
 case 4:return x>=5&&x<=9&&y<=6;case 5:return x>=5&&x<=9&&y>=6&&y<=10;case 6:return y<=3;
 case 7:return x<=4;case 8:return x>=11;case 9:return y>=11;default:return abs(x-7)+abs(y-7)<=5;}}
void reverseVisits(vector<int>&v,const vector<Action>&a){
 vector<vector<int>>g;for(int j:v){int p=coordinate(a[j].id);if(!g.empty()&&p>=0&&p==coordinate(a[g.back()[0]].id))g.back().push_back(j);else g.push_back({j});}
 reverse(g.begin(),g.end());v.clear();for(auto&grp:g)v.insert(v.end(),grp.begin(),grp.end());}
int main(int ac,char**av){if(ac<5)return 2;init();loadbase();rng.seed(stoul(av[2]));string src=av[1],out=av[4];int rounds=stoi(av[3]),limit=ac>5?stoi(av[5]):13;
 int best=fileScore(src),style=ac>6?stoi(av[6]):0;string side=out+"-alternate";int sideScore=-INF;
 for(int it=0;it<rounds;it++){
  bool other=sideScore>best-480&&ri(5)==0;auto a=readPlan(other?side+".txt":src);int n=a.size()-1,coin=0;for(int j=0;j<n;j++)if(a[j].id==COIN)coin=j;
  int l,r;int cycle=ri(6);
  if(cycle<2){l=clamp(coin-8+ri(28),0,n-1);r=n;}else if(cycle==2){l=0;r=min(n,coin+4+ri(32));}
  else if(cycle==3){l=0;r=n;}else{l=ri(n-5);r=min(n,l+18+ri(55));}
  vector<int> taken(a.size(),-1);vector<vector<int>> g;int req=0,ng=ri(100)<52?2:1;
  for(int k=0;k<ng;k++){
   int mode=ri(8),sec=(it<11&&k==0)?it:ri(11),sample=l+ri(r-l),p=coordinate(a[sample].id),rad=2+ri(4),len=3+ri(16);
   if(style==1&&k==0&&ri(2)){mode=0;sec=ri(3)?2:1;}if(style==2&&k==0&&ri(2)){mode=0;sec=ri(2)?0:3;}
   vector<int> v;for(int j=l;j<r;j++){if(taken[j]>=0)continue;int id=a[j].id,t=datatype(id),q=coordinate(id);bool choose=false;
    if(mode<3)choose=inSector(q,sec);else if(mode==3)choose=j>=sample&&j<sample+len;
    else if(mode==4)choose=p>=0&&q>=0&&manh(p,q)<=rad;
    else if(mode==5)choose=(t>=35||t>=4&&t<=6)&&abs(j-sample)<22;
    else if(mode==6)choose=(t==26||t==29||t==32||t==33||t>=13&&t<=16)&&abs(j-sample)<12;
    else choose=(id==128||id==98||id==126||t==8||t==10)&&abs(j-sample)<39;
    if(choose)v.push_back(j);}
   if(v.empty())continue;int maxlen=g.empty()?21:max(2,145/(int)(g[0].size()+1)-1);
   if((int)v.size()>maxlen){int start=ri(v.size()-maxlen+1);v=vector<int>(v.begin()+start,v.begin()+start+maxlen);}
   for(int j:v)taken[j]=g.size();if(ri(100)<16)reverseVisits(v,a);
   if(ri(100)<12&&v.size()>2){int rotateAt=1+ri(v.size()-1);rotate(v.begin(),v.begin()+rotateAt,v.end());}
   req|=1<<g.size();g.push_back(move(v));
  }
  if(g.empty())continue;
  // An alternate access door, together with a matching key, may replace a long return.
  if(g.size()==1&&ri(100)<26){set<int>has;for(auto&v:a)has.insert(v.id);
   Order miss;for(int id:base)if(id<225&&!has.count(id)&&raw[id]>=4&&raw[id]<=6)miss.push_back(id);
   if(!miss.empty()){int id=miss[ri(miss.size())],key=450+(raw[id]-4)*32;while(has.count(key))key++;g.push_back({(int)a.size(),(int)a.size()+1});a.push_back({key,0,1});a.push_back({id,0,1});}
  }
  vector<int> spine;int lo=0,hi=0,extra=6+ri(25);for(int j=0;j<=n;j++)if(taken[j]<0){if(j<l-extra)lo++;if(j<r+extra)hi++;spine.push_back(j);}
  int fee=ri(5)==0?335+ri(130):150+ri(180);bool explore=it%13==5;string where=explore?side:out;
  int gate=explore?best-450:best;int sc=chainCore(a,spine,g,req,limit,fee,where,gate,lo,hi);
  if(explore&&sc>gate)sideScore=sc;
  if(sc>best){if(explore){filesystem::copy_file(side+".txt",out+".txt",filesystem::copy_options::overwrite_existing);filesystem::copy_file(side+".ord",out+".ord",filesystem::copy_options::overwrite_existing);}
   best=sc;src=out+".txt";cerr<<it<<" hp "<<best<<" chains";for(auto&v:g)cerr<<" "<<v.size();cerr<<"\n";}
  if(it%80==79)cerr<<"round "<<it+1<<" HP "<<best<<"\n";
 }
}
