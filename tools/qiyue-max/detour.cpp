// Test different entrances, matching the number of merchant keys to the doors.
#define QIYUE_FLOAT_LIBRARY
#include "float.cpp"
int main(int ac,char**av){if(ac<5)return 2;init();loadbase();rng.seed(stoul(av[2]));string in=av[1],out=av[4];int total=stoi(av[3]),width=ac>5?stoi(av[5]):16;int best=-INF;auto orig=readPlan(in);
 for(int it=0;it<total;it++){
  auto a=orig;set<int> seen;for(auto&o:a)seen.insert(o.id);
  int cut=0;for(int i=0;i<(int)a.size();i++)if(a[i].id==COIN)cut=i;
  auto erase=[&](int id){a.erase(remove_if(a.begin(),a.end(),[&](auto&v){return v.id==id;}),a.end());seen.erase(id);};
  auto extra=[&](int id,int near){if(seen.count(id))return;auto t=find_if(a.begin(),a.end(),[&](auto&v){return v.id==near;});a.insert(t==a.end()?a.end()-1:t,{id,0,0});seen.insert(id);};
  int mode=ri(6);if(mode<=3){erase(44);if(ri(3))extra(40,25);else extra(27,25);if(ri(3)==0)extra(42,43);if(ri(3)==0)erase(69);if(ri(3)==0)erase(22);}
  if(mode==4||ri(5)==0){erase(19);if(ri(3)==0)extra(63,49);}
  if(mode==5){if(ri(2))erase(65);if(ri(2))erase(69);if(ri(2))extra(63,49);if(ri(2))extra(40,25);}
  int nk[3]={},nd[3]={};for(auto&v:a){int t=datatype(v.id);if(t>=4&&t<=6)nd[t-4]++;if(t>=35&&t<=37)nk[t-35]++;if(t==18)nd[1]--;}
  for(int k=0;k<3;k++){
   while(nk[k]>nd[k]){vector<int> all;for(int p=0;p<(int)a.size();p++)if(datatype(a[p].id)==35+k)all.push_back(a[p].id);if(all.empty())break;int j=ri(5)?all.size()-1:ri(all.size());erase(all[j]);nk[k]--;}
   while(nk[k]<nd[k]){int id=450+32*k;while(seen.count(id))id++;vector<int> at;for(int p=0;p<(int)a.size()-1;p++)if(datatype(a[p].id)>=35&&datatype(a[p].id)<=37&&p>=cut-2)at.push_back(p);
    int j=at.empty()?cut+2:at[ri(at.size())];a.insert(a.begin()+j,{id,0,0});seen.insert(id);nk[k]++;}
  }
  Order want=mode<=3?Order{40,27,25,26,11,236,12,13,14,239,29,43,42}:Order{51,36,21,20,19,4,229,3,17,50,49,48,47,64,52};
  if(mode<=3&&ri(3)==0)want={43,42,27,12,13,14,239,29,11,236,26,25,40};
  if(mode>=4&&ri(2))want={63,65,50,49,48,47,3,4,229,17,19,20,21,36,51,52,64};
  vector<int> tag(a.size(),-1);vector<vector<int>> groups(2);
  for(int id:want)for(int j=0;j<(int)a.size();j++)if(a[j].id==id){tag[j]=0;groups[0].push_back(j);}
  int pick=ri(5);for(int j=max(0,cut-6);j+1<(int)a.size();j++)if(tag[j]<0){int id=a[j].id,p=coordinate(id);bool choose=false;
   if(pick==0)choose=p>=0&&p%15>=10&&p/15>=3&&p/15<=6;
   else if(pick==1)choose=p>=0&&p%15>=11&&p/15>=8;
   else if(pick==2)choose=(id==126||id==128||id==96||id==150||id==94||id==319||id==110||id==114||id==198);
   else if(pick==3)choose=datatype(id)>=35&&datatype(id)<=37||id==22||id==38;
   else choose=p>=0&&p%15>=5&&p%15<=9&&p/15<=5;
   if(choose){tag[j]=1;groups[1].push_back(j);}}
  if(groups[0].empty())continue;
  if(groups[1].empty())groups.pop_back();else if(ri(5)==0){vector<vector<int>> blocks;for(int j:groups[1]){int p=coordinate(a[j].id);if(p>=0&&!blocks.empty()&&p==coordinate(a[blocks.back()[0]].id))blocks.back().push_back(j);else blocks.push_back({j});}reverse(blocks.begin(),blocks.end());groups[1].clear();for(auto&z:blocks)groups[1].insert(groups[1].end(),z.begin(),z.end());}
  vector<int> spine;for(int j=0;j<(int)a.size();j++)if(tag[j]<0)spine.push_back(j);
  int fee=160+ri(220),thresh=best,score=chainCore(a,spine,groups,(1<<groups.size())-1,width,fee,out,thresh,0,spine.size());
  if(score>best){best=score;cerr<<it<<" hp "<<best<<" mode "<<mode<<"\n";}
 }cerr<<"detour best "<<best<<"\n";
}
